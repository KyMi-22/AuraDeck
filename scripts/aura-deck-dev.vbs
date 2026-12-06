' AuraDeck  wscript  PowerShell
Option Explicit
Dim fso, scripts, root, command
Set fso = CreateObject("Scripting.FileSystemObject")
scripts = fso.GetParentFolderName(WScript.ScriptFullName)
root = fso.GetParentFolderName(scripts)
command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & scripts & "\dev-silent.ps1"""
CreateObject("WScript.Shell").Run command, 0, False
