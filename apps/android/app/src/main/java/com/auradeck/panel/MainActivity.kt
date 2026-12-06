package com.auradeck.panel

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.SslErrorHandler
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.Executors
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

class MainActivity : Activity() {

    companion object {
        private const val TAG = "AuraDeck"
        private const val USB_BASE = "http://127.0.0.1:17860"
        private const val DEFAULT_PORT = 17860
        private const val DEFAULT_LAN_PORT = 17861
        private const val PREFS = "auradeck.connection"
        private const val MODE_USB = "usb"
        private const val MODE_LAN = "lan"
    }

    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private lateinit var setup: ScrollView
    private lateinit var setupContent: LinearLayout
    private lateinit var status: TextView
    private lateinit var modeUsb: Button
    private lateinit var modeLan: Button
    private lateinit var usbPanel: LinearLayout
    private lateinit var lanPanel: LinearLayout
    private lateinit var hostField: EditText
    private lateinit var tokenField: EditText
    private lateinit var backToPanel: Button
    private lateinit var keepAwake: Switch
    private lateinit var loading: LinearLayout
    private lateinit var loadingText: TextView
    private lateinit var prefs: SharedPreferences
    private val io = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private var mode = MODE_USB
    private var panelBase: String? = null
    private var loaded = false
    private var generation = 0
    private var setupRequested = false
    private var destroyed = false
    private var lanHosts: List<String> = emptyList()
    private var lanFingerprint: String = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE)

        root = findViewById(R.id.root)
        web = findViewById(R.id.web)
        setup = findViewById(R.id.setup)
        setupContent = findViewById(R.id.setupContent)
        status = findViewById(R.id.status)
        modeUsb = findViewById(R.id.modeUsb)
        modeLan = findViewById(R.id.modeLan)
        usbPanel = findViewById(R.id.usbPanel)
        lanPanel = findViewById(R.id.lanPanel)
        hostField = findViewById(R.id.host)
        tokenField = findViewById(R.id.token)
        backToPanel = findViewById(R.id.backToPanel)
        keepAwake = findViewById(R.id.keepAwake)
        loading = findViewById(R.id.loading)
        loadingText = findViewById(R.id.loadingText)

        loading.isClickable = true
        findViewById<TextView>(R.id.version).text =
            getString(R.string.version_fmt, BuildConfig.VERSION_NAME)
        hostField.setText(prefs.getString("lanHost", ""))
        tokenField.setText(prefs.getString("lanToken", ""))
        lanHosts = runCatching {
            val array = JSONArray(prefs.getString("lanHosts", "[]"))
            (0 until array.length()).map { array.optString(it) }.filter { it.isNotBlank() }
        }.getOrDefault(emptyList())
        lanFingerprint = prefs.getString("lanFingerprint", "").orEmpty()
        keepAwake.isChecked = prefs.getBoolean("keepAwake", true)
        keepAwake.setOnCheckedChangeListener { _, checked ->
            prefs.edit().putBoolean("keepAwake", checked).apply()
            applyKeepAwake()
        }

        modeUsb.setOnClickListener { selectMode(MODE_USB) }
        modeLan.setOnClickListener { selectMode(MODE_LAN) }
        findViewById<Button>(R.id.connectUsb).setOnClickListener { connect() }
        findViewById<Button>(R.id.connectLan).setOnClickListener { connect() }
        findViewById<Button>(R.id.pairUsb).setOnClickListener { pairFromUsb() }
        backToPanel.setOnClickListener { showPanel() }

        configureInsets()
        configureWebView()
        selectMode(prefs.getString("mode", MODE_USB) ?: MODE_USB, persist = false)
        applyKeepAwake()

        main.postDelayed({ connect(silent = true) }, 350)
    }

    override fun onResume() {
        super.onResume()
        if (web.visibility == View.VISIBLE) enterImmersive() else exitImmersive()
        applyKeepAwake()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && web.visibility == View.VISIBLE) enterImmersive()
    }

    @Deprecated("Android 13 predictive back still routes here for this simple shell")
    override fun onBackPressed() {
        if (web.visibility == View.VISIBLE) {
            showSetup()
            return
        }
        if (loaded) {
            showPanel()
            return
        }
        super.onBackPressed()
    }

    override fun onDestroy() {
        destroyed = true
        generation += 1
        main.removeCallbacksAndMessages(null)
        io.shutdownNow()
        web.destroy()
        super.onDestroy()
    }

    // ------------------------------------------------------------------ UI state

    private fun selectMode(next: String, persist: Boolean = true) {
        mode = if (next == MODE_LAN) MODE_LAN else MODE_USB
        val usb = mode == MODE_USB
        modeUsb.background = getDrawable(if (usb) R.drawable.bg_mode_on else R.drawable.bg_mode_off)
        modeLan.background = getDrawable(if (!usb) R.drawable.bg_mode_on else R.drawable.bg_mode_off)
        modeUsb.setTextColor(if (usb) getColor(R.color.ad_accent_ink) else getColor(R.color.ad_muted))
        modeLan.setTextColor(if (!usb) getColor(R.color.ad_accent_ink) else getColor(R.color.ad_muted))
        usbPanel.visibility = if (usb) View.VISIBLE else View.GONE
        lanPanel.visibility = if (usb) View.GONE else View.VISIBLE
        if (persist) prefs.edit().putString("mode", mode).apply()
    }

    private fun showSetup() {
        setupRequested = true
        setup.visibility = View.VISIBLE
        web.visibility = View.GONE
        backToPanel.visibility = if (loaded) View.VISIBLE else View.GONE
        hideLoading()
        exitImmersive()
        applyKeepAwake()
    }

    private fun showPanel() {
        if (!loaded) return
        setupRequested = false
        setup.visibility = View.GONE
        web.visibility = View.VISIBLE
        hideLoading()
        enterImmersive()
        applyKeepAwake()
        web.requestFocus()
    }

    private fun showLoading(text: String) {
        loadingText.text = text
        loading.visibility = View.VISIBLE
    }

    private fun hideLoading() {
        loading.visibility = View.GONE
    }

    private fun setStatus(text: String, tone: String = "muted") {
        status.text = text
        status.setTextColor(
            when (tone) {
                "ok" -> getColor(R.color.ad_ok)
                "danger" -> getColor(R.color.ad_danger)
                else -> getColor(R.color.ad_muted)
            },
        )
    }

    private fun applyKeepAwake() {
        if (keepAwake.isChecked) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    // ------------------------------------------------------------------ connection

    private fun connect(silent: Boolean = false) {
        val token = tokenField.text.toString().trim()
        val host = if (mode == MODE_LAN) normalizeHost(hostField.text.toString()) else null
        if (mode == MODE_LAN && host == null) {
            setStatus("请输入电脑地址，例如 192.168.1.20:17861", "danger")
            return
        }
        if (mode == MODE_LAN && token.isEmpty()) {
            setStatus("缺少配对码：先插 USB，点“从 USB 获取 Wi-Fi 配对”", "danger")
            return
        }
        if (mode == MODE_LAN && lanFingerprint.isEmpty()) {
            setStatus("缺少证书指纹：请重新从 USB 获取 Wi-Fi 配对", "danger")
            return
        }
        if (mode == MODE_LAN && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            setStatus("LAN HTTPS 需要 Android 10+；请改用 USB 连接", "danger")
            return
        }

        val candidates = if (mode == MODE_USB) emptyList() else (listOfNotNull(host) + lanHosts).distinct()
        val attempt = ++generation
        selectMode(mode)
        if (!silent) showLoading(if (mode == MODE_USB) "正在通过 USB 连接…" else "正在通过 Wi-Fi 连接…")
        setStatus(if (mode == MODE_USB) "正在检查 USB 隧道…" else "正在检查局域网与配对码…")
        if (mode == MODE_LAN) {
            hostField.setText(host)
            prefs.edit().putString("lanHost", host).putString("lanToken", token).apply()
        }

        io.execute {
            val requestedMode = mode
            var resultMode = requestedMode
            var selectedBase = if (requestedMode == MODE_USB) USB_BASE else null
            var probe = if (requestedMode == MODE_USB) probeHealth(USB_BASE) else Probe(false)
            var lastError = "连接失败"

            if (requestedMode == MODE_LAN) {
                for (candidate in candidates) {
                    val next = probeLan("https://$candidate", token, lanFingerprint)
                    if (next.ok) {
                        selectedBase = "https://$candidate"
                        probe = next
                        break
                    }
                    lastError = next.error ?: lastError
                }
            }

            // Cable first when Wi-Fi fails; paired Wi-Fi when USB is missing.
            if (!probe.ok && requestedMode == MODE_LAN) {
                val usb = probeHealth(USB_BASE)
                if (usb.ok) {
                    selectedBase = USB_BASE
                    probe = usb
                    resultMode = MODE_USB
                }
            } else if (!probe.ok && requestedMode == MODE_USB &&
                token.isNotEmpty() && lanFingerprint.isNotEmpty() && lanHosts.isNotEmpty()) {
                for (candidate in lanHosts) {
                    val next = probeLan("https://$candidate", token, lanFingerprint)
                    if (next.ok) {
                        selectedBase = "https://$candidate"
                        probe = next
                        resultMode = MODE_LAN
                        break
                    }
                    lastError = next.error ?: lastError
                }
            }

            val base = selectedBase
            val switched = resultMode != requestedMode
            main.post {
                if (destroyed || attempt != generation) return@post
                hideLoading()
                if (probe.ok && base != null) {
                    panelBase = base
                    loaded = true
                    mode = resultMode
                    selectMode(resultMode, persist = !switched)
                    if (resultMode == MODE_LAN) {
                        val chosen = base.removePrefix("https://")
                        hostField.setText(chosen)
                        prefs.edit().putString("lanHost", chosen).apply()
                    }
                    val route = if (resultMode == MODE_USB) "USB" else "Wi-Fi"
                    val suffix = if (switched) " · 已自动回退" else ""
                    setStatus("已连接 ${probe.version ?: "AuraDeck"} · $route$suffix", "ok")
                    loadPanel(base, token)
                } else {
                    loaded = false
                    backToPanel.visibility = View.GONE
                    setStatus(if (requestedMode == MODE_LAN) "Wi-Fi 连接失败：$lastError" else (probe.error ?: lastError), "danger")
                }
            }
        }
    }

    private fun pairFromUsb() {
        val attempt = ++generation
        showLoading("正在通过 USB 获取电脑配对信息…")
        setStatus("正在读取局域网地址与配对码…")
        io.execute {
            val reply = http("$USB_BASE/api/network", null)
            val result = runCatching {
                if (reply.code !in 200..299) error("USB 未连接，或 adb reverse 尚未建立")
                val json = JSONObject(reply.body)
                val token = json.optString("token").trim()
                val enabled = json.optBoolean("lanEnabled", false)
                val tls = json.optBoolean("tls", false)
                val fingerprint = json.optString("fingerprint", "").trim()
                val port = json.optInt("port", if (tls) DEFAULT_LAN_PORT else DEFAULT_PORT)
                val hosts = json.optJSONArray("hosts")
                val list = buildList {
                    if (hosts != null) for (i in 0 until hosts.length()) add(hosts.optString(i))
                }.filter { it.isNotBlank() }.distinct()
                if (token.isEmpty()) error("电脑返回了空配对码")
                Pairing(token, enabled, tls, fingerprint, list, port)
            }
            main.post {
                if (destroyed || attempt != generation) return@post
                hideLoading()
                result.onSuccess { pairing ->
                    lanFingerprint = if (pairing.tls) pairing.fingerprint else ""
                    val savedHosts = pairing.hosts.map { hostWithPort(it, pairing.port) }.filter { it.isNotBlank() }.distinct()
                    lanHosts = savedHosts
                    val first = savedHosts.firstOrNull().orEmpty()
                    tokenField.setText(pairing.token)
                    if (first.isNotEmpty()) hostField.setText(first)
                    prefs.edit()
                        .putString("lanToken", pairing.token)
                        .putString("lanHost", first)
                        .putString("lanHosts", JSONArray(savedHosts).toString())
                        .putString("lanFingerprint", lanFingerprint)
                        .apply()
                    selectMode(MODE_LAN)
                    val ready = pairing.enabled && pairing.tls && pairing.fingerprint.isNotEmpty() && first.isNotEmpty()
                    val message = when {
                        !pairing.enabled -> "已获取配对码，但电脑还没开启 LAN。请在电脑运行 scripts/run.ps1 -Lan 后重试。"
                        !pairing.tls || pairing.fingerprint.isEmpty() -> "电脑 LAN 未返回 TLS 证书指纹，请重启 Agent 后重新配对。"
                        first.isEmpty() -> "已获取配对码，但未发现电脑的局域网地址。请手动填写电脑 IP。"
                        else -> "已配对：$first，证书指纹已固定。点“通过 Wi-Fi 连接”测试。"
                    }
                    setStatus(message, if (ready) "ok" else "muted")
                }.onFailure { error ->
                    setStatus(error.message ?: "USB 配对失败", "danger")
                }
            }
        }
    }

    private fun loadPanel(base: String, token: String) {
        setupRequested = false
        showLoading("正在加载面板…")
        if (mode == MODE_LAN) {
            // The token is a Secure/HttpOnly cookie, never part of a URL or WebView history.
            val cookie = "auradeck_token=${URLEncoder.encode(token, "UTF-8")}; Path=/; Secure; HttpOnly"
            CookieManager.getInstance().setCookie(base, cookie)
            CookieManager.getInstance().flush()
        }
        web.loadUrl("$base/")
        setup.visibility = View.GONE
        web.visibility = View.VISIBLE
        enterImmersive()
    }

    private fun probeHealth(base: String, pin: String? = null): Probe {
        val reply = http("$base/api/health", null, pin)
        if (reply.code !in 200..299) return Probe(false, error = "电脑端 AuraDeck 未响应（${reply.code}）")
        val version = runCatching { JSONObject(reply.body).optString("version") }.getOrNull()
        return Probe(true, version)
    }

    private fun probeLan(base: String, token: String, pin: String): Probe {
        if (pin.isEmpty()) return Probe(false, error = "缺少证书指纹，请重新配对")
        val health = probeHealth(base, pin)
        if (!health.ok) return Probe(false, error = "HTTPS 证书或端口不可达（${health.error}）")
        val config = http("$base/api/config", token, pin)
        if (config.code == 401) return Probe(false, error = "配对码不正确，或电脑没有开启 LAN 模式")
        if (config.code !in 200..299) return Probe(false, error = "局域网接口返回 ${config.code}")
        return health
    }

    private data class Pairing(
        val token: String,
        val enabled: Boolean,
        val tls: Boolean,
        val fingerprint: String,
        val hosts: List<String>,
        val port: Int,
    )
    private data class Probe(val ok: Boolean, val version: String? = null, val error: String? = null)
    private data class Reply(val code: Int, val body: String)

    private fun http(url: String, token: String?, pin: String? = null): Reply {
        var connection: HttpURLConnection? = null
        return try {
            val opened = URL(url).openConnection()
            connection = opened as HttpURLConnection
            connection.connectTimeout = 2500
            connection.readTimeout = 4500
            connection.requestMethod = "GET"
            connection.useCaches = false
            if (url.startsWith("https://")) {
                if (pin.isNullOrEmpty()) throw CertificateException("no pinned certificate")
                val https = connection as HttpsURLConnection
                https.sslSocketFactory = pinnedSocketFactory(pin)
                https.hostnameVerifier = HostnameVerifier { _, _ -> true }
            }
            if (token != null) connection.setRequestProperty("X-AuraDeck-Token", token)
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            Reply(code, body)
        } catch (error: Exception) {
            Log.w(TAG, "HTTP $url: ${error.message}")
            Reply(0, "")
        } finally {
            connection?.disconnect()
        }
    }

    private fun pinnedSocketFactory(pin: String): SSLSocketFactory {
        val manager = object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = Unit
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
                if (chain.isEmpty() || !matchesPin(chain[0], pin)) {
                    throw CertificateException("AuraDeck certificate does not match the paired fingerprint")
                }
            }
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
        }
        val context = SSLContext.getInstance("TLS")
        context.init(null, arrayOf<TrustManager>(manager), SecureRandom())
        return context.socketFactory
    }

    private fun matchesPin(certificate: X509Certificate, expected: String): Boolean {
        if (expected.isBlank()) return false
        val digest = MessageDigest.getInstance("SHA-256").digest(certificate.encoded)
        val actual = digest.joinToString("") { String.format(Locale.US, "%02x", it) }
        return actual.equals(expected.trim(), ignoreCase = true)
    }

    private fun normalizeHost(raw: String): String? {
        var value = raw.trim()
        if (value.isEmpty()) return null
        if (value.startsWith("http://", true)) value = value.substring(7)
        if (value.startsWith("https://", true)) value = value.substring(8)
        value = value.substringBefore('/').substringBefore('?')
        if (value.any { it.isWhitespace() }) return null
        val colon = value.lastIndexOf(':')
        val hasPort = colon > 0 && value.substring(colon + 1).toIntOrNull() != null
        if (!hasPort) value = "$value:$DEFAULT_LAN_PORT"
        return if (value.substringBeforeLast(':').isBlank()) null else value
    }

    private fun hostWithPort(host: String, port: Int): String {
        val value = host.trim()
        if (value.isEmpty()) return ""
        return if (value.substringAfterLast(':').toIntOrNull() != null) value else "$value:$port"
    }

    // ------------------------------------------------------------------ WebView

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        web.setBackgroundColor(Color.parseColor("#0E100F"))
        web.addJavascriptInterface(BatteryBridge(applicationContext), "AuraDeckNative")
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            loadsImagesAutomatically = true
            useWideViewPort = true
            loadWithOverviewMode = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            textZoom = 100
            userAgentString = "$userAgentString AuraDeckAndroid/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(web, false)
        }
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)

        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                openOrStay(request.url)

            @Suppress("DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean =
                openOrStay(Uri.parse(url))

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                if (panelBase == null || setupRequested) return
                hideLoading()
                showPanel()
                web.clearHistory()
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: android.webkit.WebResourceError,
            ) {
                super.onReceivedError(view, request, error)
                if (!request.isForMainFrame) return
                loaded = false
                showSetup()
                setStatus("面板加载失败：${error.description}", "danger")
            }

            override fun onReceivedHttpError(
                view: WebView,
                request: WebResourceRequest,
                errorResponse: android.webkit.WebResourceResponse,
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (!request.isForMainFrame) return
                if (errorResponse.statusCode == 401) {
                    loaded = false
                    showSetup()
                    setStatus("配对被拒绝：请重新从 USB 获取 Wi-Fi 配对", "danger")
                }
            }

            @SuppressLint("NewApi")
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                val expected = panelBase?.let(Uri::parse)
                val fromExpected = expected != null &&
                    error.url != null &&
                    Uri.parse(error.url).host == expected.host &&
                    Uri.parse(error.url).port == expected.port
                val certificate = runCatching { error.certificate.x509Certificate }.getOrNull()
                if (fromExpected && certificate != null && matchesPin(certificate, lanFingerprint)) {
                    handler.proceed()
                    return
                }
                handler.cancel()
                loaded = false
                showSetup()
                setStatus("TLS 证书指纹不匹配，请重新从 USB 获取 Wi-Fi 配对", "danger")
            }
        }
    }

    /** Only the paired agent origin stays in this WebView; everything else opens in a browser. */
    private fun openOrStay(uri: Uri): Boolean {
        val base = panelBase
        if (base == null) return true
        val expected = Uri.parse(base)
        if ((uri.scheme == "http" || uri.scheme == "https") &&
            uri.host == expected.host &&
            uri.port == expected.port
        ) {
            return false
        }
        if (uri.scheme == "http" || uri.scheme == "https") {
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
        }
        return true
    }

    // ------------------------------------------------------------------ system bars

    private fun configureInsets() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { _, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars())
                setupContent.setPadding(dp(24), dp(28) + bars.top, dp(24), dp(32) + bars.bottom)
                insets
            }
        } else {
            @Suppress("DEPRECATION")
            setup.setOnApplyWindowInsetsListener { _, insets ->
                setupContent.setPadding(
                    dp(24),
                    dp(28) + insets.systemWindowInsetTop,
                    dp(24),
                    dp(32) + insets.systemWindowInsetBottom,
                )
                insets
            }
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun enterImmersive() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.apply {
                hide(WindowInsets.Type.systemBars())
                systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility =
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    View.SYSTEM_UI_FLAG_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        }
    }

    private fun exitImmersive() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.show(WindowInsets.Type.systemBars())
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
        }
    }
}

/** Exposes only the phone battery level to the local AuraDeck panel. */
class BatteryBridge(private val context: Context) {
    @JavascriptInterface
    fun getBattery(): String {
        val intent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val percent = if (level >= 0 && scale > 0) (level * 100f / scale).toInt() else -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        return JSONObject().put("level", percent).put("charging", charging).toString()
    }
}
