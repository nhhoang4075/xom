# chat

Use cases for reading space/zone chat history, listing DM threads and messages, and soft-deleting chat messages over REST.

DM read state is unavailable. `DmThread.unreadCount` always returns `0` and should be hidden in the web UI.

Deleting a message publishes the `chat.removed` BusEvent after the soft delete; `apps/world` consumes it and sends `chat:removed` to the clients that can hold the message.
