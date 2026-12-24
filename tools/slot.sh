# At most three test browsers at once for all agents together. SOLO=1 waits for all three slots: use it for speed tests. Source this file, then call slot_take.
# A slot is a folder. A solo run first takes the one "solo" lock, so two of them can never hold a part of the slots each and wait for one another.
SLOT_AT="${SLOT_AT:-/tmp/f22-slot}"
slot_try() { local d="$SLOT_AT-$1"; [ -f "$d" ] && rm -f "$d" # a plain file is never a slot
  [ -d "$d" ] && [ -n "$(find "$d" -maxdepth 0 -mmin +6 2>/dev/null)" ] && rmdir "$d" 2>/dev/null; mkdir "$d" 2>/dev/null && SLOTS+=("$d"); }
slot_take() { local want=${SOLO:+4} n i d; want=${want:-1}; SLOTS=(); trap slot_free EXIT; trap 'slot_free; exit 130' INT; trap 'slot_free; exit 143' TERM
  for ((n = 0; n < ${SLOT_WAIT:-600}; n++)); do
    for d in "${SLOTS[@]}"; do [ -d "$d" ] || { slot_free; break; }; done # one of ours was cleared: start again
    if [ $want = 4 ] && [ ${#SLOTS[@]} = 0 ]; then slot_try solo || { sleep 1; continue; }; fi
    for i in 1 2 3; do [ ${#SLOTS[@]} -ge $want ] && break; slot_try $i; done
    [ ${#SLOTS[@]} -ge $want ] && return 0; [ ${#SLOTS[@]} -gt 0 ] && touch -c "${SLOTS[@]}" 2>/dev/null; sleep 1; done
  echo "no free test browser after ${SLOT_WAIT:-600} s, not run"; exit 75; }
slot_free() { local d; for d in "${SLOTS[@]}"; do rmdir "$d" 2>/dev/null; done; SLOTS=(); }
