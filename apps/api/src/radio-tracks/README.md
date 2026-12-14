# Private radio track API

The API owns mutations to `radio_tracks`. A ticket holds a slot for five minutes.
The signed PUT targets a staging key, not the playable object. Completion verifies
the size and audio duration, then copies only the verified bytes to the private
playlist key. An MP3 without a Xing or VBRI header needs a full file read to count
its frames; MP4 metadata may also be at the end. The read and copy are bounded by
the approved 15 MB limit.

Apply a one-day R2 lifecycle rule limited to `radio-staging/` before enabling
uploads in production. A PUT URL can be replayed until it expires, but a replay
cannot replace verified audio. Never apply the staging expiry rule to the final
`spaces/{spaceId}/radio/` objects. The worker removes abandoned reservations and
soft-deleted tracks; final signed reads are inline and expire in one hour.

World handles `radio.playlist_changed` and keeps the previous track and offset
when the order changes. Web loads the playlist for the authoritative revision
and signs a URL only for the current private track. Owner/Admin can upload,
reorder, and remove tracks from the radio controls.
