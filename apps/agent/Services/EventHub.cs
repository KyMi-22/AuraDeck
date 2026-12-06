using System.Collections.Concurrent;
using System.Threading.Channels;

namespace AuraDeck.Agent;

/// <summary>Fan-out of SSE frames; slow subscribers drop old frames instead of blocking the sampler.</summary>
public sealed class EventHub
{
    private readonly ConcurrentDictionary<Guid, Channel<string>> _subscribers = new();

    public (Guid Id, ChannelReader<string> Reader) Subscribe()
    {
        var id = Guid.NewGuid();
        var channel = Channel.CreateBounded<string>(new BoundedChannelOptions(8)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true,
            SingleWriter = false,
        });
        _subscribers[id] = channel;
        return (id, channel.Reader);
    }

    public void Unsubscribe(Guid id)
    {
        if (_subscribers.TryRemove(id, out var channel)) channel.Writer.TryComplete();
    }

    public void Publish(string eventName, string json)
    {
        var frame = $"event: {eventName}\ndata: {json}\n\n";
        foreach (var channel in _subscribers.Values)
            channel.Writer.TryWrite(frame);
    }

    public int SubscriberCount => _subscribers.Count;
}