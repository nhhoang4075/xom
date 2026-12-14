# chat

REST controller and Nest module for space/zone chat history, DM threads, DM messages, and deleting messages.

Deleting a message publishes `chat.removed`; `apps/world` turns it into `chat:removed`.
