-- The latest topic in a kept room, so "Your rooms" can show what each room is for
-- instead of only its code. The room DO updates it whenever the topic is set to something.
ALTER TABLE rooms ADD COLUMN topic TEXT NOT NULL DEFAULT '';
