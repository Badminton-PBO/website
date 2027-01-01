#!/usr/bin/env bash
# Zet dist/ via SFTP op de hosting, maar enkel de bestanden die veranderd zijn.
#
# Op de server staat .deploy-manifest: per bestand een sha1 van de vorige upload. Wat lokaal een andere
# (of geen) hash heeft, gaat online; de rest (o.a. wp-content, 76 MB) blijft staan. Het manifest gaat
# als laatste, dus na een afgebroken upload probeert de volgende deploy dezelfde bestanden opnieuw.
# Niets wordt verwijderd (WordPress-bestanden en oude uploads op de server blijven staan).
#
# Omgeving: FTP_SERVER, FTP_PORT (22), FTP_USERNAME, LFTP_PASSWORD, FTP_SERVER_DIR (map op de server),
# ALLES=true om alles opnieuw te uploaden (bv. als iemand op de server bestanden aanpaste).
set -euo pipefail

: "${FTP_SERVER:?}" "${FTP_USERNAME:?}" "${LFTP_PASSWORD:?}" "${FTP_SERVER_DIR:?}"
MANIFEST=.deploy-manifest
werk=$(mktemp -d)

# $2 = no: een mislukte opdracht stopt de sessie niet.
verbind() {
  lftp --env-password -u "$FTP_USERNAME" -p "${FTP_PORT:-22}" "sftp://$FTP_SERVER" \
    -e "set sftp:auto-confirm yes; set net:max-retries 3; set net:timeout 30; set net:reconnect-interval-base 5; set cmd:fail-exit ${2:-yes}; $1"
}

# Controleer of de server bereikbaar is voordat we beginnen.
if ! verbind "cd \"$FTP_SERVER_DIR\"; bye" 2>/dev/null; then
  echo "::error::De FTP-server ($FTP_SERVER) is niet bereikbaar."
  exit 1
fi

(cd dist && find . -type f ! -name "$MANIFEST" -print0 | sort -z | xargs -0 sha1sum) > "$werk/nieuw"

# Met cd, net als bij het uploaden: FTP_SERVER_DIR mag dan ook zonder / op het einde.
if [ "${ALLES:-false}" = true ]; then
  echo "ALLES=true: alles wordt geüpload."
  : > "$werk/vorig"
elif ! verbind "cd \"$FTP_SERVER_DIR\"; get \"$MANIFEST\" -o \"$werk/vorig\"; bye"; then
  echo "Geen vorig manifest op de server: alles wordt geüpload."
  : > "$werk/vorig"
fi

# Regels die enkel in het nieuwe manifest staan: nieuwe of gewijzigde bestanden. sha1sum: "<hash>  ./pad".
comm -13 <(sort "$werk/vorig") <(sort "$werk/nieuw") | cut -c45- > "$werk/teUploaden"
echo "$(wc -l < "$werk/teUploaden") van $(wc -l < "$werk/nieuw") bestanden veranderd."
if [ -s "$werk/teUploaden" ]; then sed 's|^\./||' "$werk/teUploaden"; fi
cp "$werk/nieuw" "dist/$MANIFEST"

# Eerst de mappen, in een sessie waarin een fout niet stopt (een map die al bestaat). Lukt een map
# echt niet, dan faalt de put erna wel. Dan de bestanden, het manifest als laatste.
{
  echo "cd \"$FTP_SERVER_DIR\""
  xargs -r -n1 dirname < "$werk/teUploaden" | sort -u | grep -vx . | sed 's|.*|mkdir -p -f "&"|' || true
  echo bye
} > "$werk/mappen"
{
  echo "cd \"$FTP_SERVER_DIR\""
  # Elke 100 bestanden een regel in de log, anders blijft die minutenlang stil.
  awk -v n="$(wc -l < "$werk/teUploaden")" \
    '{ print "put \"dist/" $0 "\" -o \"" $0 "\"" } NR % 100 == 0 || NR == n { print "echo \"" NR "/" n " geüpload\"" }' \
    "$werk/teUploaden"
  echo "put \"dist/$MANIFEST\" -o \"$MANIFEST\""
  echo bye
} > "$werk/opdrachten"

if [ "$(wc -l < "$werk/mappen")" -gt 2 ]; then verbind "source \"$werk/mappen\"" no || true; fi
verbind "source \"$werk/opdrachten\""
echo "Klaar."
