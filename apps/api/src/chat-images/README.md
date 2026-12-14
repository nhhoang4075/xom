# Private Room and DM images

An upload ticket writes only under `chat-image-staging/`. Completion copies
verified bytes to a different private key, so retries on a signed PUT cannot
replace an accepted message's image. Provision one-day expiry for that staging
prefix only. Never apply the staging expiry policy to `chat-images/`.

World persists the message and binds its attachment and audience in one
transaction before broadcasting. Opening an image is message-scoped: check
the frozen recipients and current read permission, then return a five-minute
inline URL. Do not list these objects in the cabinet or emit file-open events.

The worker deletes abandoned staging rows, and bound images under the approved
message retention rules. The message's opaque image marker may remain after
purging media; the binding and verified bytes are still required to sign a URL.
Private Room images are shown live and through the authorization-filtered REST
history, not in the unfiltered realtime bootstrap history.
