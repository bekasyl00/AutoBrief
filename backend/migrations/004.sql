ALTER TABLE reviews
 ADD COLUMN attachment_name text,
 ADD COLUMN attachment_mime text,
 ADD COLUMN attachment_data bytea;
