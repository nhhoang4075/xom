# chat

Use cases for reading space/zone chat history, listing DM threads and messages, and soft-deleting chat messages over REST.

DM read state is unavailable. `DmThread.unreadCount` always returns `0` and should be hidden in the web UI.

Other clients may keep showing a deleted chat message until they reload. Issue #105 tracks broadcasting `chat:removed` through `apps/world`.
