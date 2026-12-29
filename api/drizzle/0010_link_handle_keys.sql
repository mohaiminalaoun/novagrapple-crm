-- Changed in place: dropping the column would also drop its unique index and the contact check.
ALTER TABLE "prospects" ALTER COLUMN "handle_key" SET EXPRESSION AS (nullif(case
	when lower(btrim(handle)) ~ '^(https?://)?((www|m)\.)?facebook\.com/profile\.php\?([^#]*&)?id=([0-9]+).*$'
		then regexp_replace(lower(btrim(handle)), '^(https?://)?((www|m)\.)?facebook\.com/profile\.php\?([^#]*&)?id=([0-9]+).*$', 'facebook.com/profile.php?id=\5')
	when lower(btrim(handle)) ~ '^(https?://|[^/?#@]+\.[^/?#]+/[^/?#])'
	and lower(btrim(handle)) !~ '^(https?://)?((www|m)\.)?instagram\.com/'
		then regexp_replace(regexp_replace(lower(btrim(handle)), '^(https?://)?((www|m)\.)?', ''), '/*([?#].*)?$', '')
	else regexp_replace(regexp_replace(regexp_replace(
		lower(btrim(handle)),
		'^(https?://)?((www|m)\.)?instagram\.com/', ''),
		'[/?#].*$', ''),
		'^@+', '')
end, ''));
