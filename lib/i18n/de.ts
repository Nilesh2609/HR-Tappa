// German texts, keyed by the English text (see lib/i18n/index.ts). Formal "Sie".
// Words used (2026-11-15): ein-/ausstempeln, Pause, Schicht, Dienstplan (Schedule), Stundenzettel
// (Timesheet), Leitung (manager), Sticker, Ort (place). Durations stay "8h 29m", times HH:mm.
// A text without an entry here shows in English, so a missing line never breaks a screen.
// lib/i18n/index.test.ts checks that every text used in a translated file has an entry.

export const de: Record<string, string> = {
  "Tap the sticker":
    "Handy an den Sticker halten",
  "Hold your phone to the sticker at the entrance to clock in or out.":
    "Halten Sie Ihr Handy an den Sticker am Eingang, um ein- oder auszustempeln.",
  "No internet":
    "Kein Internet",
  "Try again":
    "Erneut versuchen",
  "Your tap was <b>not</b> saved. Move to Wi-Fi or mobile data and tap again.":
    "Ihr Stempeln wurde <b>nicht</b> gespeichert. Wechseln Sie zu WLAN oder mobilen Daten und halten Sie das Handy erneut an den Sticker.",
  "No connection":
    "Keine Verbindung",
  "We couldn't reach the server, so your tap was probably <b>not</b> saved. Move to Wi-Fi or mobile data and press Try again.":
    "Wir konnten den Server nicht erreichen, daher wurde Ihr Stempeln wahrscheinlich <b>nicht</b> gespeichert. Wechseln Sie zu WLAN oder mobilen Daten und tippen Sie auf „Erneut versuchen“.",
  "If it did go through, Try again won't record it twice.":
    "Falls es doch angekommen ist, wird es bei „Erneut versuchen“ nicht doppelt erfasst.",
  "That didn't work":
    "Das hat nicht geklappt",
  "Nothing was recorded.":
    "Es wurde nichts erfasst.",
  "Nothing changed":
    "Nichts geändert",
  "You're still on your break.":
    "Sie sind weiterhin in der Pause.",
  "You're still clocked in.":
    "Sie sind weiterhin eingestempelt.",
  "You're still clocked out.":
    "Sie sind weiterhin ausgestempelt.",
  "Clocked in":
    "Eingestempelt",
  "Place":
    "Ort",
  "Date":
    "Datum",
  "Clocked out of {place}":
    "Aus {place} ausgestempelt",
  "Clocked out of {place} at {time} (in since {since}). If you left earlier, tell your manager what time.":
    "Sie wurden um {time} aus {place} ausgestempelt (eingestempelt seit {since}). Wenn Sie früher gegangen sind, sagen Sie Ihrer Leitung, um wie viel Uhr.",
  "Not clocked out last time":
    "Letztes Mal nicht ausgestempelt",
  "You clocked in on {day} at {time} and didn't clock out. Tell your manager what time you left.":
    "Sie haben sich am {day} um {time} eingestempelt und nicht ausgestempelt. Sagen Sie Ihrer Leitung, um wie viel Uhr Sie gegangen sind.",
  "10-hour limit":
    "10-Stunden-Grenze",
  "Break or clock out?":
    "Pause oder ausstempeln?",
  "Worked so far":
    "Bisher gearbeitet",
  "In":
    "Kommen",
  "Out":
    "Gehen",
  "Start break":
    "Pause starten",
  "Clock out":
    "Ausstempeln",
  "Nothing changes until you press a button. Breaks are not paid working time.":
    "Es ändert sich nichts, bis Sie eine Schaltfläche drücken. Pausen sind keine bezahlte Arbeitszeit.",
  "On break":
    "In der Pause",
  "Break started":
    "Pause begonnen",
  "In since":
    "Seit",
  "Back to work":
    "Zurück zur Arbeit",
  "Tap the sticker again when your break is over. Your break is not paid.":
    "Halten Sie Ihr Handy wieder an den Sticker, wenn Ihre Pause vorbei ist. Die Pause wird nicht bezahlt.",
  "Break over":
    "Pause beendet",
  "Break":
    "Pause",
  "From":
    "Von",
  "To":
    "Bis",
  "Clock out instead":
    "Stattdessen ausstempeln",
  "You're back at work.":
    "Sie sind wieder bei der Arbeit.",
  "Breaks this shift":
    "Pausen in dieser Schicht",
  "{duration} in all.":
    "Insgesamt {duration}.",
  "Clock out now?":
    "Jetzt ausstempeln?",
  "Yes, clock out":
    "Ja, ausstempeln",
  "Yes, clock out of {place}":
    "Ja, aus {place} ausstempeln",
  "I forgot to clock out – start a new shift":
    "Ich habe das Ausstempeln vergessen – neue Schicht beginnen",
  "Nothing changes until you press a button. If you forgot to clock out, start a new shift and tell your manager what time you left.":
    "Es ändert sich nichts, bis Sie eine Schaltfläche drücken. Wenn Sie das Ausstempeln vergessen haben, beginnen Sie eine neue Schicht und sagen Sie Ihrer Leitung, um wie viel Uhr Sie gegangen sind.",
  "Already saved":
    "Bereits gespeichert",
  "Your tap had already gone through, so nothing was recorded twice.":
    "Ihr Stempeln war bereits angekommen, daher wurde nichts doppelt erfasst.",
  "Your shift was already changed (for example by your manager), so nothing was recorded.":
    "Ihre Schicht wurde bereits geändert (zum Beispiel von Ihrer Leitung), daher wurde nichts erfasst.",
  "You're clocked in at the {place} since {time}.":
    "Sie sind seit {time} im {place} eingestempelt.",
  "You're clocked in since {time}.":
    "Sie sind seit {time} eingestempelt.",
  "You're clocked out.":
    "Sie sind ausgestempelt.",
  "You're on a break since {time}.":
    "Sie sind seit {time} in der Pause.",
  "Tap the sticker again if you want to clock in or out.":
    "Halten Sie Ihr Handy erneut an den Sticker, wenn Sie ein- oder ausstempeln möchten.",
  "Still clocked in at {place}":
    "Noch eingestempelt im {place}",
  "Clock out of {place} and clock in here":
    "Aus {place} ausstempeln und hier einstempeln",
  "Just clock out of {place}":
    "Nur aus {place} ausstempeln",
  "You clocked in at the {place} at {time} on {day} and didn't clock out. This sticker is the {here}.":
    "Sie haben sich am {day} um {time} im {place} eingestempelt und nicht ausgestempelt. Dieser Sticker gehört zum {here}.",
  "You clocked in at the {place} at {time} and didn't clock out. This sticker is the {here}.":
    "Sie haben sich um {time} im {place} eingestempelt und nicht ausgestempelt. Dieser Sticker gehört zum {here}.",
  "Nothing changes until you press a button. If you left the {place} earlier, tell your manager what time.":
    "Es ändert sich nichts, bis Sie eine Schaltfläche drücken. Wenn Sie das {place} früher verlassen haben, sagen Sie Ihrer Leitung, um wie viel Uhr.",
  "less than a minute ago":
    "vor weniger als einer Minute",
  "{n} minute ago":
    "vor {n} Minute",
  "{n} minutes ago":
    "vor {n} Minuten",
  "End break already?":
    "Pause schon beenden?",
  "No, stay on break":
    "Nein, in der Pause bleiben",
  "Yes, end my break":
    "Ja, Pause beenden",
  "Your break started {ago}, at {time}.":
    "Ihre Pause hat {ago}, um {time}, begonnen.",
  "You clocked in {ago}, at {time} ({place}).":
    "Sie haben sich {ago}, um {time}, eingestempelt ({place}).",
  "You clocked in {ago}, at {time}.":
    "Sie haben sich {ago}, um {time}, eingestempelt.",
  "You clocked out {ago}, at {time} ({place}).":
    "Sie haben sich {ago}, um {time}, ausgestempelt ({place}).",
  "You clocked out {ago}, at {time}.":
    "Sie haben sich {ago}, um {time}, ausgestempelt.",
  "Clock out already?":
    "Schon ausstempeln?",
  "Clock in again?":
    "Nochmal einstempeln?",
  "No, stay clocked in":
    "Nein, eingestempelt bleiben",
  "No, stay clocked out":
    "Nein, ausgestempelt bleiben",
  "Yes, clock out now":
    "Ja, jetzt ausstempeln",
  "Yes, clock in again":
    "Ja, erneut einstempeln",
  "This sticker isn't working":
    "Dieser Sticker funktioniert nicht",
  "Please tell your manager. Nothing was recorded.":
    "Bitte sagen Sie Ihrer Leitung Bescheid. Es wurde nichts erfasst.",
  "You've been clocked in since {time} on {day} ({duration}).":
    "Sie sind seit {time} am {day} eingestempelt ({duration}).",
  "You've been clocked in since {time} ({duration}).":
    "Sie sind seit {time} eingestempelt ({duration}).",
  "You've been clocked in at the {place} since {time} on {day} ({duration}). This sticker is the {here}.":
    "Sie sind seit {time} am {day} im {place} eingestempelt ({duration}). Dieser Sticker gehört zum {here}.",
  "You've been clocked in at the {place} since {time} ({duration}). This sticker is the {here}.":
    "Sie sind seit {time} im {place} eingestempelt ({duration}). Dieser Sticker gehört zum {here}.",
  "tapped {duration}":
    "gestempelt {duration}",
  "you said {min} min":
    "Ihre Angabe {min} Min.",
  "legal minimum {min} min":
    "gesetzliches Minimum {min} Min.",
  "Clocked out":
    "Ausgestempelt",
  "Worked (breaks off)":
    "Gearbeitet (ohne Pausen)",
  "Worked":
    "Gearbeitet",
  "tapped out at the {place}":
    "ausgestempelt im {place}",
  "Break taken?":
    "Pause gemacht?",
  "You worked over 6 hours and didn't tap a break. How long was your break in all?":
    "Sie haben über 6 Stunden gearbeitet und keine Pause gestempelt. Wie lang war Ihre Pause insgesamt?",
  "None":
    "Keine",
  "minutes":
    "Minuten",
  "Saving…":
    "Wird gespeichert…",
  "Saved: no break. You can change it for 10 minutes.":
    "Gespeichert: keine Pause. Sie können das 10 Minuten lang ändern.",
  "Saved: {min} min. You can change it for 10 minutes.":
    "Gespeichert: {min} Min. Sie können das 10 Minuten lang ändern.",
  "In minutes. Over 6 hours the law needs a 30-minute break; what's missing is taken off.":
    "In Minuten. Bei über 6 Stunden verlangt das Gesetz 30 Minuten Pause; was fehlt, wird abgezogen.",
  "Breaks":
    "Pausen",
  "{duration} not paid ({parts}).":
    "{duration} unbezahlt ({parts}).",
  "You were on a break: it ended when you clocked out.":
    "Sie waren in der Pause: Sie endete mit dem Ausstempeln.",
  "Over 10 hours":
    "Über 10 Stunden",
  "You worked {duration} {day}, over the 10-hour limit. Your manager will check it.":
    "Sie haben {day} {duration} gearbeitet, mehr als die 10-Stunden-Grenze. Ihre Leitung prüft das.",
  "today":
    "heute",
  "on {day}":
    "am {day}",
  "Today in total":
    "Heute insgesamt",
  "In total {day}":
    "Insgesamt {day}",
  "Planned break":
    "Geplante Pause",
  "Your schedule had a break from {from} to {to}. If you left during it, tell your manager what time. To start your next shift, tap the sticker again.":
    "In Ihrem Dienstplan war eine Pause von {from} bis {to}. Wenn Sie währenddessen gegangen sind, sagen Sie Ihrer Leitung, um wie viel Uhr. Um Ihre nächste Schicht zu beginnen, halten Sie das Handy erneut an den Sticker.",
  "Still trying…":
    "Wird weiter versucht…",
  "One moment…":
    "Einen Moment…",
  "Stay here until you see Clocked in or Clocked out.":
    "Bleiben Sie hier, bis Sie „Eingestempelt“ oder „Ausgestempelt“ sehen.",
  "All done. You can lock your phone.":
    "Fertig. Sie können Ihr Handy sperren.",
  "Not you? This was recorded for {person}. Sign out, then tell your manager.":
    "Nicht Sie? Das wurde für {person} erfasst. Melden Sie sich ab und sagen Sie es Ihrer Leitung.",
  "Not you? Sign out. Nothing was recorded.":
    "Nicht Sie? Melden Sie sich ab. Es wurde nichts erfasst.",
  "Sign out":
    "Abmelden",
  "Settings":
    "Einstellungen",
  "My hours":
    "Meine Stunden",
  "This week":
    "Diese Woche",
  "Status":
    "Status",
  "Status: On break":
    "Status: In der Pause",
  "Status: In":
    "Status: Eingestempelt",
  "Status: Out":
    "Status: Ausgestempelt",
  "On break since {time}":
    "In der Pause seit {time}",
  "Clocked in since {time}":
    "Eingestempelt seit {time}",
  "Not clocked in":
    "Nicht eingestempelt",
  "Break {break} · worked {worked} so far":
    "Pause {break} · bisher {worked} gearbeitet",
  "{worked} worked so far":
    "Bisher {worked} gearbeitet",
  "Last out {time} on {date}":
    "Zuletzt ausgestempelt um {time} am {date}",
  "No shifts yet":
    "Noch keine Schichten",
  "Tap the sticker to clock in":
    "Zum Einstempeln das Handy an den Sticker halten",
  "Tap the sticker when your break is over.":
    "Halten Sie das Handy an den Sticker, wenn Ihre Pause vorbei ist.",
  "Tap the sticker again for a break or to clock out.":
    "Halten Sie das Handy erneut an den Sticker für eine Pause oder zum Ausstempeln.",
  "Tap your phone on the sticker at the entrance.":
    "Halten Sie Ihr Handy an den Sticker am Eingang.",
  "Almost 10 hours":
    "Fast 10 Stunden",
  "Forgot to clock out":
    "Ausstempeln vergessen",
  "This month":
    "Dieser Monat",
  "Totals include your current shift so far.":
    "Die Summen enthalten Ihre laufende Schicht bis jetzt.",
  "Breaks are not paid, so they are taken off. Over 6 hours the law needs a 30-minute break: what you didn't take is taken off too.":
    "Pausen werden nicht bezahlt und daher abgezogen. Bei über 6 Stunden verlangt das Gesetz 30 Minuten Pause: Was Sie nicht genommen haben, wird ebenfalls abgezogen.",
  "Worked shifts":
    "Gearbeitete Schichten",
  "Today":
    "Heute",
  "worked":
    "gearbeitet",
  "now":
    "jetzt",
  "no clock-out":
    "kein Ausstempeln",
  "+1 day":
    "+1 Tag",
  "Over 10h":
    "Über 10 Std.",
  "Added by hand":
    "Von Hand hinzugefügt",
  "Edited":
    "Bearbeitet",
  "{n} day":
    "{n} Tag",
  "{n} days":
    "{n} Tage",
  "open":
    "offen",
  "No shifts planned yet. Your manager adds them on the schedule.":
    "Noch keine Schichten geplant. Ihre Leitung trägt sie im Dienstplan ein.",
  "Next shift":
    "Nächste Schicht",
  "Mon":
    "Mo",
  "Tue":
    "Di",
  "Wed":
    "Mi",
  "Thu":
    "Do",
  "Fri":
    "Fr",
  "Sat":
    "Sa",
  "Sun":
    "So",
  "Calendar":
    "Kalender",
  "{n} planned":
    "{n} geplant",
  "planned {times}":
    "geplant {times}",
  "Planned":
    "Geplant",
  "Planned at {place}":
    "Geplant im {place}",
  "Loading…":
    "Wird geladen…",
  "No shift.":
    "Keine Schicht.",
  "Nothing planned.":
    "Nichts geplant.",
  "{min}m break":
    "{min}m Pause",
  "Previous week":
    "Vorherige Woche",
  "Previous month":
    "Vorheriger Monat",
  "Next week":
    "Nächste Woche",
  "Next month":
    "Nächster Monat",
  "Already showing this week":
    "Diese Woche wird bereits angezeigt",
  "Already showing this month":
    "Dieser Monat wird bereits angezeigt",
  "Go to this week":
    "Zu dieser Woche springen",
  "Go to this month":
    "Zu diesem Monat springen",
  "Choose week":
    "Woche wählen",
  "Choose month":
    "Monat wählen",
  "Go to date":
    "Zum Datum springen",
  "Dashboard":
    "Übersicht",
  "Schedule":
    "Dienstplan",
  "Timesheet":
    "Stundenzettel",
  "Staff":
    "Personal",
  "Places & stickers":
    "Orte & Sticker",
  "Admin":
    "Admin",
  "Manager":
    "Leitung",
  "Worker":
    "Mitarbeitende",
  "Filter":
    "Filter",
  "Filter, {n} in use":
    "Filter, {n} aktiv",
  "Reset":
    "Zurücksetzen",
  "Show results":
    "Ergebnisse anzeigen",
  "Showing":
    "Angezeigt",
  "Stop showing {name}":
    "{name} nicht mehr anzeigen",
  "No shifts could be read from this photo. You can type them in below.":
    "Aus diesem Foto konnten keine Schichten gelesen werden. Sie können sie unten eintragen.",
  "Added from paper timesheet":
    "Vom Papier-Stundenzettel übernommen",
  "Pick who worked.":
    "Wählen Sie, wer gearbeitet hat.",
  "Add the date.":
    "Tragen Sie das Datum ein.",
  "Add the clock-in and clock-out time.":
    "Tragen Sie Kommen und Gehen ein.",
  "Reading the paper sheet…":
    "Papierzettel wird gelesen …",
  "This takes a few seconds. You'll check every line before anything is added.":
    "Das dauert ein paar Sekunden. Sie prüfen jede Zeile, bevor etwas übernommen wird.",
  "Check the paper sheet":
    "Papierzettel prüfen",
  "Compare each line with the photo, fix anything that's wrong and remove lines you don't want. Rows marked CHECK were hard to read.":
    "Vergleichen Sie jede Zeile mit dem Foto, korrigieren Sie Fehler und entfernen Sie Zeilen, die Sie nicht übernehmen möchten. Zeilen mit PRÜFEN waren schwer zu lesen.",
  "Line {n}":
    "Zeile {n}",
  "Check":
    "Prüfen",
  "Remove line {n}":
    "Zeile {n} entfernen",
  "Written: “{name}”":
    "Geschrieben: „{name}“",
  "Pick a person":
    "Person wählen",
  "Break (minutes)":
    "Pause (Minuten)",
  "Add a line":
    "Zeile hinzufügen",
  "Adding…":
    "Wird übernommen …",
  "{n} shift added from the paper sheet.":
    "{n} Schicht vom Papierzettel übernommen.",
  "{n} shifts added from the paper sheet.":
    "{n} Schichten vom Papierzettel übernommen.",
  "Add {n} shift":
    "{n} Schicht übernehmen",
  "Add {n} shifts":
    "{n} Schichten übernehmen",
  "Reading paper sheets isn't set up yet. An admin needs to add the reading key in Convex.":
    "Das Lesen von Papierzetteln ist noch nicht eingerichtet. Ein Admin muss den Schlüssel in Convex hinterlegen.",
  "Couldn't reach the reading service. Try again.":
    "Der Lesedienst ist nicht erreichbar. Bitte erneut versuchen.",
  "The reading key isn't valid. An admin needs to check it in Convex.":
    "Der Schlüssel zum Lesen ist ungültig. Ein Admin muss ihn in Convex prüfen.",
  "The sheet couldn't be read right now. Try again.":
    "Der Zettel konnte gerade nicht gelesen werden. Bitte erneut versuchen.",
  "The sheet couldn't be read. Try a clearer photo.":
    "Der Zettel konnte nicht gelesen werden. Bitte ein schärferes Foto machen.",
  "Nobody is clocked in right now. They'll show up here when they tap the sticker.":
    "Gerade ist niemand eingestempelt. Wer den Sticker antippt, erscheint hier.",
  "Nothing planned for today. Shifts planned on the Schedule show up here.":
    "Für heute ist nichts geplant. Schichten aus dem Dienstplan erscheinen hier.",
  "Reactivate {name}?":
    "{name} wieder aktivieren?",
  "They can sign in and clock in again. Planned shifts that were removed when they were deactivated don't come back.":
    "Die Person kann sich wieder anmelden und einstempeln. Geplante Schichten, die beim Deaktivieren entfernt wurden, kommen nicht zurück.",
  "Photo of the paper sheet: it's read, you check it, then it's added": "Foto vom Papierzettel: wird gelesen, Sie prüfen, dann wird übernommen",
  "Filter: period, place and people": "Filter: Zeitraum, Ort und Personen",
  "Download an Excel report for the days you pick": "Excel-Bericht für die gewählten Tage herunterladen",
  "Add a person to the staff": "Eine Person zum Personal hinzufügen",
  "Edit: name, places, role, status": "Bearbeiten: Name, Orte, Rolle, Status",
  "Deactivate: can't sign in or clock in any more": "Deaktivieren: kann sich nicht mehr anmelden oder einstempeln",
  "Reactivate: can sign in and clock in again": "Reaktivieren: kann sich wieder anmelden und einstempeln",
  "Add a worked shift by hand": "Gearbeitete Schicht von Hand nachtragen",
  "Review: check this day over 10 hours": "Prüfen: diesen Tag über 10 Stunden prüfen",
  "Edit: times, breaks or place": "Bearbeiten: Zeiten, Pausen oder Ort",
  "Remove: takes the shift out of the hours (kept in the history)": "Entfernen: nimmt die Schicht aus den Stunden (bleibt im Verlauf)",
  "Menu":
    "Menü",
  "Close menu":
    "Menü schließen",
  "You":
    "Persönlich",
  "Setup":
    "Einrichtung",
  "Something went wrong":
    "Etwas ist schiefgelaufen",
  "Check your internet connection and try again.":
    "Prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.",
  "Clock in or out":
    "Ein- oder ausstempeln",
  "Not registered":
    "Nicht registriert",
  "Your account is switched off":
    "Ihr Konto ist deaktiviert",
  "You're not on the staff list":
    "Sie stehen nicht auf der Personalliste",
  "You signed in as <b>{email}</b>.":
    "Sie haben sich als <b>{email}</b> angemeldet.",
  "You can't clock in with this account any more. If this is a mistake, talk to your manager.":
    "Mit diesem Konto können Sie nicht mehr einstempeln. Falls das ein Fehler ist, sprechen Sie mit Ihrer Leitung.",
  "This email isn't on the staff list. Show this screen to your manager, or sign in with a different email.":
    "Diese E-Mail-Adresse steht nicht auf der Personalliste. Zeigen Sie diesen Bildschirm Ihrer Leitung oder melden Sie sich mit einer anderen E-Mail-Adresse an.",
  "Ask your manager to add you. Use the same email address they add.":
    "Bitten Sie Ihre Leitung, Sie hinzuzufügen. Verwenden Sie dieselbe E-Mail-Adresse, die dort eingetragen wird.",
  "Your tap was not recorded. Sign in with the right email and you'll come straight back to it.":
    "Ihr Stempeln wurde nicht erfasst. Melden Sie sich mit der richtigen E-Mail-Adresse an, dann kommen Sie direkt dorthin zurück.",
  "Sign in with a different email":
    "Mit einer anderen E-Mail-Adresse anmelden",
  "Sign in":
    "Anmelden",
  "Your tap will count as soon as you've signed in.":
    "Ihr Stempeln zählt, sobald Sie angemeldet sind.",
  "Sign in once with the email address your manager added. After that, tapping the sticker is enough.":
    "Melden Sie sich einmal mit der E-Mail-Adresse an, die Ihre Leitung eingetragen hat. Danach genügt es, das Handy an den Sticker zu halten.",
  "You'll get a 6-digit code by email. No password needed.":
    "Sie erhalten einen 6-stelligen Code per E-Mail. Ein Passwort ist nicht nötig.",
  "Your language and your account.":
    "Ihre Sprache und Ihr Konto.",
  "Language":
    "Sprache",
  "Saved to your account, so it is the same on every phone and computer you sign in on.":
    "Wird in Ihrem Konto gespeichert und gilt daher auf jedem Handy und Computer, auf dem Sie sich anmelden.",
  "Your account":
    "Ihr Konto",
  "Name":
    "Name",
  "Email":
    "E-Mail",
  "Role":
    "Rolle",
  "To change your name or email, ask an admin.":
    "Um Ihren Namen oder Ihre E-Mail-Adresse zu ändern, fragen Sie bei den Admins nach.",
  "+{duration} so far (still clocked in)":
    "+{duration} bisher (noch eingestempelt)",
  "To change your name or email, ask your manager.":
    "Um Ihren Namen oder Ihre E-Mail-Adresse zu ändern, fragen Sie Ihre Leitung.",
  "You've already worked {worked} {day}, over the 10-hour limit. Your manager will check it.":
    "Sie haben {day} bereits {worked} gearbeitet, mehr als die 10-Stunden-Grenze. Ihre Leitung prüft das.",
  "Today so far: {worked}. You can work {left} more today (10-hour limit).":
    "Heute bisher: {worked}. Sie können heute noch {left} arbeiten (10-Stunden-Grenze).",
  "So far {day}: {worked}. You can work {left} more (10-hour limit).":
    "Bisher {day}: {worked}. Sie können noch {left} arbeiten (10-Stunden-Grenze).",
  "Your sign-in has run out. Sign out, sign in again, then tap the sticker.":
    "Ihre Anmeldung ist abgelaufen. Melden Sie sich ab und wieder an und halten Sie dann das Handy an den Sticker.",
  "You're not registered yet. Ask your manager to add you.":
    "Sie sind noch nicht registriert. Bitten Sie Ihre Leitung, Sie hinzuzufügen.",
  "Your account was deactivated. Ask the owner.":
    "Ihr Konto wurde deaktiviert. Fragen Sie die Geschäftsleitung.",
  "This shift isn't there any more.":
    "Diese Schicht gibt es nicht mehr.",
  "Clock out first, then say how long your break was.":
    "Stempeln Sie zuerst aus und geben Sie dann an, wie lang Ihre Pause war.",
  "It's too late to change this here. Tell your manager how long your break was.":
    "Dafür ist es hier zu spät. Sagen Sie Ihrer Leitung, wie lang Ihre Pause war.",
  "Your manager has already changed this shift. Tell them how long your break was.":
    "Ihre Leitung hat diese Schicht bereits geändert. Sagen Sie ihr, wie lang Ihre Pause war.",
  "Your breaks were already recorded with the sticker.":
    "Ihre Pausen wurden bereits mit dem Sticker erfasst.",
  "Pick None, 15, 30 or 45 minutes.":
    "Wählen Sie Keine, 15, 30 oder 45 Minuten.",
  "That break is longer than the shift.":
    "Diese Pause ist länger als die Schicht.",
  "Something went wrong. Please try again.":
    "Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.",
  "No places yet. An admin adds them under Setup → Places & stickers.":
    "Noch keine Orte. Ein Admin legt sie unter Einrichtung → Orte & Sticker an.",
  "Not coming":
    "Kommt nicht",
  "Nobody works here yet. Add people and set where they work under Staff.":
    "Hier arbeitet noch niemand. Legen Sie unter Personal Personen an und stellen Sie ein, wo sie arbeiten.",
  "Nobody works here yet. An admin adds people and sets where they work under Staff.":
    "Hier arbeitet noch niemand. Ein Admin legt unter Personal Personen an und stellt ein, wo sie arbeiten.",
  "Everyone":
    "Alle",
  "No usual job":
    "Kein üblicher Job",
  "Plan schedule":
    "Dienst planen",
  "View":
    "Ansicht",
  "Week":
    "Woche",
  "Month":
    "Monat",
  "Person":
    "Person",
  "Status and notes":
    "Status und Notizen",
  "staff on":
    "im Dienst",
  "Plan a shift":
    "Schicht planen",
  "for {name} on {day}":
    "für {name} am {day}",
  "{name}: status and note":
    "{name}: Status und Notiz",
  "Note: {note}":
    "Notiz: {note}",
  "Rooms booked":
    "Gebuchte Zimmer",
  "Staff on":
    "Im Dienst",
  "Hours":
    "Stunden",
  "Scroll the table sideways to see every day and the hours.":
    "Tabelle seitlich scrollen, um alle Tage und die Stunden zu sehen.",
  "Call them, plan someone else for the shift, or tell an admin if they're not coming.":
    "Rufen Sie an, planen Sie jemand anderen für die Schicht ein oder sagen Sie den Admins Bescheid, wenn die Person nicht kommt.",
  "Status & note":
    "Status & Notiz",
  "usually {place}":
    "meist {place}",
  "Note:":
    "Hinweis:",
  "{name}, {day}, {times}{details}. Change":
    "{name}, {day}, {times}{details}. Ändern",
  "Plan {name} on {day}":
    "{name} am {day} planen",
  "shift":
    "Schicht",
  "shifts":
    "Schichten",
  "{day}{today}: {count} {unit}{flagged}. Open this week":
    "{day}{today}: {count} {unit}{flagged}. Diese Woche öffnen",
  "{n} not available":
    "{n} nicht verfügbar",
  "+{n} more":
    "+{n} weitere",
  "The number is how many shifts they have that day. Click a day to open its week and plan or change shifts.":
    "Die Zahl zeigt, wie viele Schichten die Person an diesem Tag hat. Klicken Sie auf einen Tag, um die Woche zu öffnen und Schichten zu planen oder zu ändern.",
  "The number is how many staff are on that day. Click a day to open its week and plan or change shifts.":
    "Die Zahl zeigt, wie viele Personen an diesem Tag im Dienst sind. Klicken Sie auf einen Tag, um die Woche zu öffnen und Schichten zu planen oder zu ändern.",
  "Enter a whole number of rooms from 0 to 999":
    "Geben Sie eine ganze Zahl von Zimmern zwischen 0 und 999 ein",
  "Booked rooms, {day} (empty = not set)":
    "Gebuchte Zimmer, {day} (leer = nicht gesetzt)",
  "Save rooms":
    "Zimmer speichern",
  "Rooms":
    "Zimmer",
  "Booked rooms, {day}: {rooms}. Change":
    "Gebuchte Zimmer, {day}: {rooms}. Ändern",
  "not set":
    "nicht gesetzt",
  "Saved {name}'s status and note":
    "Status und Notiz von {name} gespeichert",
  "Applies from now until you change it. There is no end date, so set it back to Working when they return.":
    "Gilt ab jetzt, bis Sie es ändern. Es gibt kein Enddatum. Setzen Sie den Status wieder auf Arbeitet, wenn die Person zurück ist.",
  "Cancel":
    "Abbrechen",
  "Save":
    "Speichern",
  "No job":
    "Kein Job",
  "About {d} (end not fixed)":
    "Etwa {d} (Ende offen)",
  "ends the next day":
    "endet am nächsten Tag",
  "break {d}":
    "Pause {d}",
  "someone":
    "jemand",
  "{name} is already planned {list} that day.":
    "{name} ist an diesem Tag bereits eingeplant: {list}.",
  "{time} at {place}":
    "{time} im {place}",
  "They are marked {status} right now (no end date). Check before planning this shift.":
    "Die Person ist derzeit als {status} markiert (ohne Enddatum). Bitte prüfen Sie das, bevor Sie diese Schicht planen.",
  "{name} is marked {status} right now (no end date). Check before planning this shift.":
    "{name} ist derzeit als {status} markiert (ohne Enddatum). Bitte prüfen Sie das, bevor Sie diese Schicht planen.",
  "They usually work at {place}.":
    "Die Person arbeitet meist im {place}.",
  "{name} usually works at {place}.":
    "{name} arbeitet meist im {place}.",
  "Enter the start and an expected end (it counts for planned hours)":
    "Geben Sie den Beginn und ein erwartetes Ende ein (es zählt für die geplanten Stunden)",
  "Enter the start and end time":
    "Geben Sie Beginn und Ende ein",
  "The second part has to start after the first part ends (after the break).":
    "Der zweite Teil muss nach dem Ende des ersten Teils beginnen (nach der Pause).",
  "Choose who works this shift":
    "Wählen Sie, wer diese Schicht arbeitet",
  "Saved {who}'s planned shift":
    "Geplante Schicht von {who} gespeichert",
  "Planned {who} · {said} · {place}, {day}":
    "{who} geplant · {said} · {place}, {day}",
  "Show":
    "Anzeigen",
  "Planned {who} · {said}":
    "{who} geplant · {said}",
  "Removed {who}'s planned shift":
    "Geplante Schicht von {who} entfernt",
  "Change planned shift":
    "Geplante Schicht ändern",
  "Saved. Choose the next person for this day, or close when you're done.":
    "Gespeichert. Wählen Sie die nächste Person für diesen Tag oder schließen Sie, wenn Sie fertig sind.",
  "Who":
    "Wer",
  "Choose a person":
    "Person wählen",
  "Day":
    "Tag",
  "To hand this shift over, pick someone else.":
    "Um diese Schicht zu übergeben, wählen Sie eine andere Person.",
  "Someone missing? Add them under Staff.":
    "Jemand fehlt? Legen Sie die Person unter Personal an.",
  "Someone missing? An admin adds new people under Staff.":
    "Jemand fehlt? Ein Admin legt neue Personen unter Personal an.",
  "{reason}. Pick someone else to cover it; handing it over or moving it to another day clears “Not coming”.":
    "{reason}. Wählen Sie eine andere Person als Vertretung. Wenn Sie die Schicht übergeben oder auf einen anderen Tag verschieben, wird „Kommt nicht“ gelöscht.",
  "Their note:":
    "Notiz zur Person:",
  "Job for both parts":
    "Job für beide Teile",
  "Job for this shift":
    "Job für diese Schicht",
  "Not their usual job ({job}).":
    "Nicht der übliche Job der Person ({job}).",
  "none":
    "keiner",
  "Quick pick":
    "Schnellauswahl",
  "Planned break (not paid)":
    "Geplante Pause (unbezahlt)",
  "Add second part (after a break)":
    "Zweiten Teil hinzufügen (nach einer Pause)",
  "Remove {who}'s planned shift?":
    "Geplante Schicht von {who} entfernen?",
  "Keep it":
    "Behalten",
  "Remove":
    "Entfernen",
  "Plan another shift this day":
    "Weitere Schicht an diesem Tag planen",
  "Remove shift":
    "Schicht entfernen",
  "Plan both parts":
    "Beide Teile planen",
  "Plan shift":
    "Schicht planen",
  "Save and plan another":
    "Speichern und weitere planen",
  "Close":
    "Schließen",
  "and":
    "und",
  "First part":
    "Erster Teil",
  "Second part (after the break)":
    "Zweiter Teil (nach der Pause)",
  "Remove second part":
    "Zweiten Teil entfernen",
  "Times":
    "Zeiten",
  "Start":
    "Beginn",
  "Expected end":
    "Erwartetes Ende",
  "End":
    "Ende",
  "End not fixed":
    "Ende offen",
  "Shows as <b>{time}–open</b>. The expected end only counts for planned hours.":
    "Wird als <b>{time}–offen</b> angezeigt. Das erwartete Ende zählt nur für die geplanten Stunden.",
  "Working":
    "Arbeitet",
  "On vacation":
    "Im Urlaub",
  "Sick":
    "Krank",
  "Day off":
    "Frei",
  "Training":
    "Schulung",
  "{label} · Replan":
    "{label} · Neu planen",
  "Place not set":
    "Ort nicht gesetzt",
  "tap again for all":
    "erneut tippen für alle",
  "Tap again to show all places":
    "Erneut tippen, um alle Orte zu zeigen",
  "Choose a day":
    "Tag wählen",
  "Previous day":
    "Vorheriger Tag",
  "{label}: {day}. Open calendar":
    "{label}: {day}. Kalender öffnen",
  "Next day":
    "Nächster Tag",
  "Show times":
    "Zeiten anzeigen",
  "Not a time. Type it like 17:30 (or 1730, 17).":
    "Keine Uhrzeit. Geben Sie sie so ein: 17:30 (oder 1730, 17).",
  "{start} to open end (about {end})":
    "{start} bis offenes Ende (etwa {end})",
  "{start} to {end}":
    "{start} bis {end}",
  "Early":
    "Früh",
  "Lunch":
    "Mittag",
  "Late":
    "Spät",
  "Evening":
    "Abend",
  "Night":
    "Nacht",
  "Morning":
    "Vormittag",
  "Break shift":
    "Geteilte Schicht",
  "Last week":
    "Letzte Woche",
  "In {n} weeks":
    "In {n} Wochen",
  "{n} weeks ago":
    "Vor {n} Wochen",
  "Last month":
    "Letzter Monat",
  "In {n} months":
    "In {n} Monaten",
  "{n} months ago":
    "Vor {n} Monaten",
  "This pay period":
    "Diese Abrechnungsperiode",
  "Next pay period":
    "Nächste Abrechnungsperiode",
  "Last pay period":
    "Letzte Abrechnungsperiode",
  "In {n} pay periods":
    "In {n} Abrechnungsperioden",
  "{n} pay periods ago":
    "Vor {n} Abrechnungsperioden",
  "About {d}":
    "Etwa {d}",
  "Total {d}":
    "Insgesamt {d}",
  "About {d} paid":
    "Etwa {d} bezahlt",
  "{d} paid":
    "{d} bezahlt",
  "Pick a valid week":
    "Wählen Sie eine gültige Woche",
  "A schedule week starts on Monday":
    "Eine Dienstplanwoche beginnt am Montag",
  "Pick a valid day":
    "Wählen Sie einen gültigen Tag",
  "That place doesn't exist any more":
    "Diesen Ort gibt es nicht mehr",
  "{name} has no rooms to count":
    "{name} hat keine Zimmer zum Zählen",
  "Pick valid dates":
    "Wählen Sie gültige Daten",
  "Pick at most 6 weeks":
    "Wählen Sie höchstens 6 Wochen",
  "Someone just removed this planned shift. Close and look again.":
    "Jemand hat diese geplante Schicht gerade entfernt. Schließen Sie und sehen Sie noch einmal nach.",
  "Write a short reason (at least 3 characters)":
    "Schreiben Sie einen kurzen Grund (mindestens 3 Zeichen)",
  "Planned break: pick none, 15, 30, 45 or 60 minutes":
    "Geplante Pause: Wählen Sie keine, 15, 30, 45 oder 60 Minuten",
  "Planned break: it must be shorter than the shift":
    "Geplante Pause: Sie muss kürzer sein als die Schicht",
  "That job doesn't exist any more":
    "Diesen Job gibt es nicht mehr",
  "Enter start and end times like 09:00":
    "Geben Sie Beginn und Ende ein, zum Beispiel 09:00",
  "{name} is deactivated. Choose someone else, or remove this shift.":
    "{name} ist deaktiviert. Wählen Sie eine andere Person oder entfernen Sie diese Schicht.",
  "A shift can be at most 16 hours":
    "Eine Schicht darf höchstens 16 Stunden dauern",
  "That time doesn't exist that night (the clocks change). Pick another time.":
    "Diese Uhrzeit gibt es in dieser Nacht nicht (Zeitumstellung). Wählen Sie eine andere Uhrzeit.",
  "{name} already has a shift then: {a}–{b} at {place}. Change that one or pick other times.":
    "{name} hat dann schon eine Schicht: {a}–{b} im {place}. Ändern Sie diese oder wählen Sie andere Zeiten.",
  "Second part: it has to start after the first part ends (after the break)":
    "Zweiter Teil: Er muss nach dem Ende des ersten Teils beginnen (nach der Pause)",
  "This person isn't on the list any more":
    "Diese Person steht nicht mehr auf der Liste",
  "Keep the note under 500 characters":
    "Halten Sie die Notiz unter 500 Zeichen",
  "Only admins can do this. Ask the owner.":
    "Das können nur Admins. Fragen Sie den Inhaber.",
  "Only managers and admins can do this.":
    "Das können nur Leitung und Admins.",
  "Marked {status}":
    "Markiert als {status}",
  "Planned yesterday <b>{range}</b>":
    "Gestern geplant <b>{range}</b>",
  "Planned <b>{range}</b>":
    "Geplant <b>{range}</b>",
  "no tap during the whole shift":
    "kein Stempeln während der ganzen Schicht",
  "started {since} ago":
    "vor {since} gestartet",
  "Marked {status}, so probably not coming. Mark it, or add the worked shift if they came.":
    "Als {status} markiert, kommt also wahrscheinlich nicht. Markieren Sie es oder tragen Sie die gearbeitete Schicht nach, falls die Person doch kam.",
  "Add a worked shift for {name}":
    "Gearbeitete Schicht für {name} nachtragen",
  "Add worked shift":
    "Gearbeitete Schicht nachtragen",
  "Mark {name} as not coming today":
    "{name} als „kommt heute nicht“ markieren",
  "Not coming today":
    "Kommt heute nicht",
  "In now":
    "Jetzt im Dienst",
  "Since":
    "Seit",
  "Time in":
    "Zeit im Dienst",
  "Actions":
    "Aktionen",
  "{n} in":
    "{n} im Dienst",
  "Nobody here right now.":
    "Gerade niemand hier.",
  "Usually {place}":
    "Meist {place}",
  "from {time}":
    "ab {time}",
  "Since {time}":
    "Seit {time}",
  "{name} left without clocking out? Add the clock-out time":
    "{name} ist gegangen, ohne auszustempeln? Ausstempelzeit nachtragen",
  "Clocked out?":
    "Ausgestempelt?",
  "Live":
    "Live",
  "Needs attention":
    "Braucht Aufmerksamkeit",
  "Planned today":
    "Heute geplant",
  "Urgent":
    "Dringend",
  "Still clocked in after being deactivated":
    "Noch eingestempelt nach der Deaktivierung",
  "Clocked in {day} {date} at <b>{time}</b>, never clocked out":
    "Eingestempelt am {day} {date} um <b>{time}</b>, nie ausgestempelt",
  "Clocked in {day} {date} at <b>{time}</b>, {ago} ago":
    "Eingestempelt am {day} {date} um <b>{time}</b>, vor {ago}",
  "Add {name}'s clock-out time":
    "Ausstempelzeit von {name} nachtragen",
  "Add clock-out time":
    "Ausstempelzeit nachtragen",
  "Needs check":
    "Muss geprüft werden",
  "<b>{duration}</b> on {date} ({n} shifts) · check the times and write why":
    "<b>{duration}</b> am {date} ({n} Schichten) · Zeiten prüfen und den Grund notieren",
  "<b>{duration}</b> on {date} · check the times and write why":
    "<b>{duration}</b> am {date} · Zeiten prüfen und den Grund notieren",
  "Review {name}'s long day on {date}":
    "Langen Tag von {name} am {date} prüfen",
  "Review day":
    "Tag prüfen",
  "<b>{total}</b> {day} · over the limit since {time}":
    "<b>{total}</b> {day} · über der Grenze seit {time}",
  "<b>{total}</b> {day} · reaches 10h at {time}":
    "<b>{total}</b> {day} · erreicht 10h um {time}",
  "Ask {name} to finish now. After they clock out, the day comes back here to review.":
    "Bitten Sie {name}, jetzt Schluss zu machen. Nach dem Ausstempeln erscheint der Tag hier zur Prüfung.",
  "Ask {name} to finish by {time}.":
    "Bitten Sie {name}, bis {time} fertig zu sein.",
  "Today's schedule":
    "Dienstplan heute",
  "Time":
    "Zeit",
  "State":
    "Status",
  "Nothing planned here.":
    "Hier ist nichts geplant.",
  "Not clocked out":
    "Nicht ausgestempelt",
  "Not in":
    "Nicht da",
  "Came after all · was marked Not coming ({reason})":
    "Doch gekommen · war als „kommt nicht“ markiert ({reason})",
  "Not coming · {reason} · {name}":
    "Kommt nicht · {reason} · {name}",
  "Clear “Not coming” for {name}":
    "„Kommt nicht“ für {name} entfernen",
  "Undo: {name} is coming after all":
    "Rückgängig: {name} kommt doch",
  "“Not coming” cleared for {name}":
    "„Kommt nicht“ für {name} entfernt",
  "{name} is expected again":
    "{name} wird wieder erwartet",
  "Clear":
    "Entfernen",
  "Undo":
    "Rückgängig",
  "Yesterday":
    "Gestern",
  "{label}: go to the list":
    "{label}: zur Liste",
  "Heads-up":
    "Hinweis",
  "No-show":
    "Nicht erschienen",
  "Swapped shift":
    "Schicht getauscht",
  "{name}: not coming today":
    "{name}: kommt heute nicht",
  "{name} is not coming today?":
    "{name} kommt heute nicht?",
  "The alert goes away and today's schedule shows “Not coming” with your reason. No hours are added or removed. You can undo it in Today's schedule.":
    "Die Meldung verschwindet und der Dienstplan von heute zeigt „Kommt nicht“ mit Ihrem Grund. Es werden keine Stunden hinzugefügt oder entfernt. Sie können es im Dienstplan von heute rückgängig machen.",
  "Mark as not coming":
    "Als „kommt nicht“ markieren",
  "{n} needs attention":
    "{n} braucht Aufmerksamkeit",
  "{n} need attention":
    "{n} brauchen Aufmerksamkeit",
  "Admins":
    "Admins",
  "Managers":
    "Leitung",
  "Workers":
    "Mitarbeitende",
  "Any status":
    "Jeder Status",
  "Deactivated":
    "Deaktiviert",
  "{name} is active again":
    "{name} ist wieder aktiv",
  "{name} is deactivated":
    "{name} ist deaktiviert",
  "{n} deactivated":
    "{n} deaktiviert",
  "Add person":
    "Person hinzufügen",
  "No staff yet. Add the first person.":
    "Noch kein Personal. Fügen Sie die erste Person hinzu.",
  "Search and filters":
    "Suche und Filter",
  "Search":
    "Suchen",
  "Search name or email":
    "Name oder E-Mail suchen",
  "Works at":
    "Arbeitet in",
  "{shown} of {total} shown":
    "{shown} von {total} angezeigt",
  "No one matches “{search}” ({place}).":
    "Niemand passt zu „{search}“ ({place}).",
  "No one matches “{search}”.":
    "Niemand passt zu „{search}“.",
  "No one at {place} with this status.":
    "Niemand im {place} mit diesem Status.",
  "No one with this status.":
    "Niemand mit diesem Status.",
  "Show everyone":
    "Alle anzeigen",
  "Deactivate {name}?":
    "{name} deaktivieren?",
  "They won't be able to sign in or clock in. Their past hours stay, and you can reactivate them any time.":
    "Die Person kann sich nicht mehr anmelden oder einstempeln. Ihre bisherigen Stunden bleiben erhalten, und Sie können sie jederzeit wieder aktivieren.",
  "Deactivate":
    "Deaktivieren",
  "Not signed in yet":
    "Noch nicht angemeldet",
  "(you)":
    "(Sie)",
  "Edit {name}":
    "{name} bearbeiten",
  "Edit":
    "Bearbeiten",
  "Deactivate {name}":
    "{name} deaktivieren",
  "Reactivate {name}":
    "{name} wieder aktivieren",
  "Reactivate":
    "Wieder aktivieren",
  "{n} admin":
    "{n} Admin",
  "{n} admins":
    "{n} Admins",
  "{n} manager":
    "{n} Leitung",
  "{n} managers":
    "{n} Leitungen",
  "{n} worker":
    "{n} Mitarbeitende",
  "{n} workers":
    "{n} Mitarbeitende",
  "{name} is deactivated. {n} planned shift removed from the schedule.":
    "{name} ist deaktiviert. {n} geplante Schicht wurde aus dem Dienstplan entfernt.",
  "{name} is deactivated. {n} planned shifts removed from the schedule.":
    "{name} ist deaktiviert. {n} geplante Schichten wurden aus dem Dienstplan entfernt.",
  "{n} person":
    "{n} Person",
  "{n} people":
    "{n} Personen",
  "Their {n} planned shift from now on will be removed from the schedule. Reactivating doesn't bring them back.":
    "Die {n} geplante Schicht ab jetzt wird aus dem Dienstplan entfernt. Beim Reaktivieren kommt sie nicht zurück.",
  "Their {n} planned shifts from now on will be removed from the schedule. Reactivating doesn't bring them back.":
    "Die {n} geplanten Schichten ab jetzt werden aus dem Dienstplan entfernt. Beim Reaktivieren kommen sie nicht zurück.",
  "{name} (deactivated)":
    "{name} (deaktiviert)",
  "Couldn't create the Excel file. Please try again.":
    "Die Excel-Datei konnte nicht erstellt werden. Bitte versuchen Sie es erneut.",
  "Preparing…":
    "Wird vorbereitet …",
  "Export to Excel":
    "Als Excel exportieren",
  "Period and filters":
    "Zeitraum und Filter",
  "Period":
    "Zeitraum",
  "Custom":
    "Zeitraum",
  "Show removed shifts":
    "Entfernte Schichten anzeigen",
  "Removed":
    "Entfernt",
  "The start date must be before the end date.":
    "Das Startdatum muss vor dem Enddatum liegen.",
  "Pick a range of 3 months or less.":
    "Wählen Sie einen Zeitraum von höchstens 3 Monaten.",
  "Too many shifts to show at once. Pick a shorter period, one person or one place.":
    "Zu viele Schichten auf einmal. Wählen Sie einen kürzeren Zeitraum, eine Person oder einen Ort.",
  "<b>{n}</b> without clock-out, not counted in the hours.":
    "<b>{n}</b> ohne Ausstempeln, nicht in den Stunden gezählt.",
  "Swipe the table sideways to see every column.":
    "Tabelle seitlich wischen, um alle Spalten zu sehen.",
  "Totals":
    "Summen",
  "<b>{n}</b> without clock-out · not counted":
    "<b>{n}</b> ohne Ausstempeln · nicht gezählt",
  "No finished shifts in this range.":
    "Keine beendeten Schichten in diesem Zeitraum.",
  "No worked shifts in this range.":
    "Keine gearbeiteten Schichten in diesem Zeitraum.",
  "Duration":
    "Dauer",
  "Notes":
    "Hinweise",
  "Details":
    "Details",
  "Total":
    "Gesamt",
  "Review {name}'s day on {date}":
    "Tag von {name} am {date} prüfen",
  "Review":
    "Prüfen",
  "Edit {name}'s shift on {date}":
    "Schicht von {name} am {date} bearbeiten",
  "Remove {name}'s shift on {date}":
    "Schicht von {name} am {date} entfernen",
  "Check before you export":
    "Vor dem Export prüfen",
  "The file would be missing hours or have days nobody has checked. Fix them first, or export anyway.":
    "In der Datei würden Stunden fehlen oder es gäbe Tage, die niemand geprüft hat. Beheben Sie das zuerst oder exportieren Sie trotzdem.",
  "{date} from {time}":
    "{date} ab {time}",
  "Add the clock-out time for {name} on {date}":
    "Ausstempelzeit für {name} am {date} nachtragen",
  "Still clocked in":
    "Noch eingestempelt",
  "and {n} more in the table.":
    "und {n} weitere in der Tabelle.",
  "Export anyway":
    "Trotzdem exportieren",
  "Fix first":
    "Zuerst beheben",
  "{n} to check":
    "{n} zu prüfen",
  "Open all days":
    "Alle Tage aufklappen",
  "Close all days":
    "Alle Tage zuklappen",
  "{n} shift":
    "{n} Schicht",
  "{n} shifts":
    "{n} Schichten",
  "{n} shift has no clock-out time, so its hours are missing from the file (still clocked in, or forgot to clock out).":
    "{n} Schicht hat keine Ausstempelzeit, daher fehlen ihre Stunden in der Datei (noch eingestempelt oder Ausstempeln vergessen).",
  "{n} shifts have no clock-out time, so their hours are missing from the file (still clocked in, or forgot to clock out).":
    "{n} Schichten haben keine Ausstempelzeit, daher fehlen ihre Stunden in der Datei (noch eingestempelt oder Ausstempeln vergessen).",
  "{n} day over 10 hours hasn't been checked yet.":
    "{n} Tag über 10 Stunden wurde noch nicht geprüft.",
  "{n} days over 10 hours haven't been checked yet.":
    "{n} Tage über 10 Stunden wurden noch nicht geprüft.",
  "Add a place":
    "Ort hinzufügen",
  "No sticker is set up yet. Name the place where the sticker will hang, and HR-Tappa makes a private link for it.":
    "Noch kein Sticker eingerichtet. Geben Sie den Ort an, an dem der Sticker hängen wird, und HR-Tappa erstellt dafür einen privaten Link.",
  "Set up the first place":
    "Ersten Ort einrichten",
  "Places":
    "Orte",
  "Sticker link":
    "Sticker-Link",
  "Keep these links private: with one, staff could clock in without being at the door. Replace a link only if it was shared or photographed.":
    "Halten Sie diese Links privat: Mit einem Link könnte Personal einstempeln, ohne an der Tür zu sein. Ersetzen Sie einen Link nur, wenn er weitergegeben oder fotografiert wurde.",
  "Sticker link for {name}, ending in {end}":
    "Sticker-Link für {name}, endet auf {end}",
  "{name} link copied without https://":
    "Link für {name} ohne https:// kopiert",
  "{name} link copied":
    "Link für {name} kopiert",
  "Couldn't copy. Select the link here and copy it by hand.":
    "Kopieren nicht möglich. Markieren Sie den Link hier und kopieren Sie ihn von Hand.",
  "Copy the full {name} link":
    "Vollständigen Link für {name} kopieren",
  "Copy link":
    "Link kopieren",
  "Copy the {name} link without https:// (for NFC Tools)":
    "Link für {name} ohne https:// kopieren (für NFC Tools)",
  "Copy for NFC Tools":
    "Für NFC Tools kopieren",
  "Replace the {name} link. The old sticker stops working.":
    "Link für {name} ersetzen. Der alte Sticker funktioniert dann nicht mehr.",
  "Replace link":
    "Link ersetzen",
  "Sticker link for {name} created":
    "Sticker-Link für {name} erstellt",
  "Name the place where the sticker will hang. HR-Tappa makes a private link for it.":
    "Geben Sie den Ort an, an dem der Sticker hängen wird. HR-Tappa erstellt dafür einen privaten Link.",
  "For another building or entrance with its own sticker. HR-Tappa makes a private link for it.":
    "Für ein weiteres Gebäude oder einen weiteren Eingang mit eigenem Sticker. HR-Tappa erstellt dafür einen privaten Link.",
  "Name of the place":
    "Name des Ortes",
  "e.g. Hotel":
    "z. B. Hotel",
  "Creating…":
    "Wird erstellt …",
  "Create sticker link":
    "Sticker-Link erstellen",
  "Add place":
    "Ort hinzufügen",
  "New link for {name}. The old sticker no longer works: write the new link onto it now.":
    "Neuer Link für {name}. Der alte Sticker funktioniert nicht mehr: Schreiben Sie jetzt den neuen Link darauf.",
  "Replace the {name} link?":
    "Link für {name} ersetzen?",
  "The {name} sticker stops working straight away. Nobody can clock in there until you write the new link onto it. If the sticker just isn't working, this won't fix it: try the “Sticker not working?” steps first. Other places and hours already recorded are not affected.":
    "Der Sticker für {name} funktioniert sofort nicht mehr. Dort kann niemand einstempeln, bis Sie den neuen Link daraufschreiben. Wenn der Sticker nur nicht funktioniert, hilft das nicht: Probieren Sie zuerst die Schritte unter „Sticker funktioniert nicht?“. Andere Orte und bereits erfasste Stunden sind nicht betroffen.",
  "Replacing…":
    "Wird ersetzt …",
  "How to write the sticker":
    "So beschreiben Sie den Sticker",
  "Install a free NFC writing app, e.g. “NFC Tools” (iPhone or Android).":
    "Installieren Sie eine kostenlose NFC-Schreib-App, z. B. „NFC Tools“ (iPhone oder Android).",
  "Copy the link of that place above and send it to that phone. Each sticker gets its own place’s link.":
    "Kopieren Sie oben den Link des Ortes und senden Sie ihn an dieses Handy. Jeder Sticker bekommt den Link seines eigenen Ortes.",
  "In the app: Write. <b>Remove any old records</b> from the list first, so it holds only one link (a phone opens only the first one).":
    "In der App: Schreiben. <b>Entfernen Sie zuerst alle alten Einträge</b> aus der Liste, damit sie nur einen Link enthält (ein Handy öffnet nur den ersten).",
  "Add a record → URL → paste the link <b>without https://</b> (use “Copy for NFC Tools”; the app adds https:// by itself).":
    "Eintrag hinzufügen → URL → Link <b>ohne https://</b> einfügen (nutzen Sie „Für NFC Tools kopieren“; die App ergänzt https:// selbst).",
  "Tap Write and hold the phone on the sticker until it confirms.":
    "Tippen Sie auf Schreiben und halten Sie das Handy an den Sticker, bis es bestätigt.",
  "Check with Read: <b>one</b> record, and its last characters match the link above.":
    "Mit Lesen prüfen: <b>ein</b> Eintrag, und seine letzten Zeichen passen zum Link oben.",
  "Test while clocked <b>out</b>: tap the sticker. You should see “Clocked in” with the right place. Tap again to clock out.":
    "Testen Sie, solange Sie <b>ausgestempelt</b> sind: Tippen Sie auf den Sticker. Sie sollten „Eingestempelt“ mit dem richtigen Ort sehen. Tippen Sie erneut, um auszustempeln.",
  "Sticker not working? Check in this order":
    "Sticker funktioniert nicht? In dieser Reihenfolge prüfen",
  "Test while clocked <b>out</b>. A tap while clocked in clocks you out, whichever sticker it is. Phone unlocked, NFC on, hold the top of the phone on the sticker for 2 seconds.":
    "Testen Sie, solange Sie <b>ausgestempelt</b> sind. Ein Tippen im eingestempelten Zustand stempelt Sie aus, egal an welchem Sticker. Handy entsperrt, NFC an, die Oberseite des Handys 2 Sekunden an den Sticker halten.",
  "Read the sticker with NFC Tools (Read). It must hold <b>one</b> record, and the link must end in:":
    "Lesen Sie den Sticker mit NFC Tools (Lesen). Er muss <b>einen</b> Eintrag enthalten, und der Link muss enden auf:",
  "“Empty tag” means nothing is written yet.":
    "„Empty tag“ bedeutet, dass noch nichts geschrieben ist.",
  "Wrong, empty or more than one record? Write it again (see “How to write the sticker”).":
    "Falscher, leerer oder mehr als ein Eintrag? Schreiben Sie ihn neu (siehe „So beschreiben Sie den Sticker“).",
  "Only if the link was shared or photographed: replace the link, then write the new one onto the sticker straight away.":
    "Nur wenn der Link weitergegeben oder fotografiert wurde: Ersetzen Sie den Link und schreiben Sie den neuen sofort auf den Sticker.",
  "{n} place":
    "{n} Ort",
  "{n} places":
    "{n} Orte",
  "declared none":
    "keine angegeben",
  "declared {min}m":
    "angegeben {min}m",
  "legal minimum +{min}m":
    "gesetzliches Minimum +{min}m",
  "Added":
    "Hinzugefügt",
  "next day":
    "nächster Tag",
  "breaks {list}":
    "Pausen {list}",
  "{action} {date} by {name}: “{reason}” ({details})":
    "{action} {date} von {name}: „{reason}“ ({details})",
  "no clock-out time":
    "keine Ausstempelzeit",
  "still clocked in":
    "noch eingestempelt",
  "10h checked":
    "10h geprüft",
  "Hide details of {name}'s shift":
    "Details der Schicht von {name} ausblenden",
  "Show details of {name}'s shift":
    "Details der Schicht von {name} anzeigen",
  "Hide details":
    "Details ausblenden",
  "Show details":
    "Details anzeigen",
  "{off} off · paid {paid} so far":
    "{off} abgezogen · bezahlt {paid} bisher",
  "{off} off · paid {paid}":
    "{off} abgezogen · bezahlt {paid}",
  "Day total":
    "Tagessumme",
  "so far":
    "bisher",
  "still clocked in, check it after they clock out":
    "noch eingestempelt, prüfen Sie es nach dem Ausstempeln",
  "confirmed: “{reason}” · {name}":
    "bestätigt: „{reason}“ · {name}",
  "over 10 hours, needs check":
    "über 10 Stunden, muss geprüft werden",
  "Reason":
    "Grund",
  "Breaks were":
    "Pausen waren",
  "Was":
    "War",
  "All changes ({n})":
    "Alle Änderungen ({n})",
  "Worker: own hours only":
    "Mitarbeitende: nur eigene Stunden",
  "Manager: plans the schedule":
    "Leitung: plant den Dienstplan",
  "Admin: everything":
    "Admin: alles",
  "Clocks in and out, sees their own hours and planned shifts.":
    "Stempelt ein und aus, sieht die eigenen Stunden und geplanten Schichten.",
  "Also plans the schedule for every place.":
    "Plant zusätzlich den Dienstplan für jeden Ort.",
  "Sees and changes everything: staff, hours, stickers, schedule.":
    "Sieht und ändert alles: Personal, Stunden, Sticker, Dienstplan.",
  "No job yet":
    "Noch kein Job",
  "Choose where they work":
    "Wählen Sie, wo die Person arbeitet",
  "Saved {name}":
    "{name} gespeichert",
  "Added {name}":
    "{name} hinzugefügt",
  "They sign in with this email address to clock in.":
    "Die Person meldet sich mit dieser E-Mail-Adresse an, um einzustempeln.",
  "To change your own email, ask another admin. A new email signs you out of the app.":
    "Um Ihre eigene E-Mail zu ändern, bitten Sie einen anderen Admin. Mit einer neuen E-Mail werden Sie aus der App abgemeldet.",
  "They'll need to sign in again with the new email.":
    "Die Person muss sich mit der neuen E-Mail erneut anmelden.",
  "What they can open in the app":
    "Was die Person in der App öffnen kann",
  "You can't change this for yourself.":
    "Das können Sie für sich selbst nicht ändern.",
  "Tap every place they work at. They can still tap in anywhere.":
    "Tippen Sie jeden Ort an, an dem die Person arbeitet. Sie kann trotzdem überall einstempeln.",
  "Usual job":
    "Üblicher Job",
  "What they do at work (not what they can open in the app). Each planned shift can still be for another job, at any place.":
    "Was die Person bei der Arbeit macht (nicht, was sie in der App öffnen kann). Jede geplante Schicht kann trotzdem für einen anderen Job an einem beliebigen Ort sein.",
  "Note (optional)":
    "Notiz (optional)",
  "e.g. No late shifts on Fridays. Can also work in the Hotel kitchen.":
    "z. B. Freitags keine Spätschichten. Kann auch in der Hotelküche arbeiten.",
  "Only admins and managers see this, never the person themselves. Keep it to work facts.":
    "Nur Admins und Leitung sehen das, nie die Person selbst. Beschränken Sie sich auf Fakten zur Arbeit.",
  "Forgot to clock in":
    "Einstempeln vergessen",
  "Phone battery dead":
    "Handy-Akku leer",
  "Wrong time":
    "Falsche Uhrzeit",
  "Duration: {d}":
    "Dauer: {d}",
  "ends the next day ({date})":
    "endet am nächsten Tag ({date})",
  "paid {net} ({brk} break, incl. legal minimum)":
    "bezahlt {net} ({brk} Pause, inkl. gesetzliches Minimum)",
  "paid {net} ({brk} break)":
    "bezahlt {net} ({brk} Pause)",
  "Clock-out must be after clock-in":
    "Das Ausstempeln muss nach dem Einstempeln liegen",
  "Choose who this shift is for":
    "Wählen Sie, für wen diese Schicht ist",
  "Choose where they worked":
    "Wählen Sie, wo die Person gearbeitet hat",
  "Enter the clock-in time":
    "Geben Sie die Einstempelzeit ein",
  "Enter the clock-out time, or tick “Still clocked in”":
    "Geben Sie die Ausstempelzeit ein oder setzen Sie das Häkchen bei „Noch eingestempelt“",
  "Pick which of the two times you mean (the clocks go back that night)":
    "Wählen Sie, welche der beiden Zeiten Sie meinen (in dieser Nacht werden die Uhren zurückgestellt)",
  "Fill in both times of every break, or remove the empty one":
    "Füllen Sie beide Zeiten jeder Pause aus oder entfernen Sie die leere",
  "Declared break: whole minutes, e.g. 30":
    "Angegebene Pause: ganze Minuten, z. B. 30",
  "Saved {name}'s shift":
    "Schicht von {name} gespeichert",
  "Added a shift for {name}":
    "Schicht für {name} hinzugefügt",
  "Edit {name}'s shift":
    "Schicht von {name} bearbeiten",
  "For someone who came in but didn't tap. The planned start is filled in: change it to when they really started.":
    "Für jemanden, der gearbeitet, aber nicht gestempelt hat. Der geplante Beginn ist eingetragen: Ändern Sie ihn auf den tatsächlichen Beginn.",
  "For when someone worked but couldn't tap. It shows as “Added by hand”.":
    "Für den Fall, dass jemand gearbeitet hat, aber nicht stempeln konnte. Es erscheint als „Von Hand hinzugefügt“.",
  "Clocked in {date} at {time} with no clock-out time yet. Enter the time they left. The original times are kept in the history.":
    "Eingestempelt am {date} um {time}, noch ohne Ausstempelzeit. Geben Sie die Zeit ein, zu der die Person gegangen ist. Die ursprünglichen Zeiten bleiben im Verlauf erhalten.",
  "Recorded: {date} {from} – {to} next day. The original times are kept in the history.":
    "Erfasst: {date} {from} – {to} am nächsten Tag. Die ursprünglichen Zeiten bleiben im Verlauf erhalten.",
  "Recorded: {date} {from} – {to}. The original times are kept in the history.":
    "Erfasst: {date} {from} – {to}. Die ursprünglichen Zeiten bleiben im Verlauf erhalten.",
  "Worked at":
    "Gearbeitet in",
  "Date (the day it started)":
    "Datum (der Tag des Beginns)",
  "Shift date":
    "Datum der Schicht",
  "Clock-in":
    "Einstempeln",
  "Clock-out":
    "Ausstempeln",
  "Remove break {n}":
    "Pause {n} entfernen",
  "Remove this break":
    "Diese Pause entfernen",
  "Break {n}":
    "Pause {n}",
  "Declared at clock-out":
    "Beim Ausstempeln angegeben",
  "Other (minutes)":
    "Andere (Minuten)",
  "min":
    "Min.",
  "“–” = they didn't say (“Break taken?” on the receipt).":
    "„–“ = nichts angegeben („Pause genommen?“ auf dem Beleg).",
  "Add break":
    "Pause hinzufügen",
  "Save changes":
    "Änderungen speichern",
  "{label}: which {time}?":
    "{label}: welche {time}?",
  "{label}: {time} happens twice that night (the clocks go back). Which one?":
    "{label}: {time} kommt in dieser Nacht zweimal vor (die Uhren werden zurückgestellt). Welche?",
  "First {time} (summer time, before the change)":
    "Erste {time} (Sommerzeit, vor der Umstellung)",
  "Second {time} (winter time, after the change)":
    "Zweite {time} (Winterzeit, nach der Umstellung)",
  "Reason (required)":
    "Grund (erforderlich)",
  "Suggested reasons":
    "Vorgeschlagene Gründe",
  "Or type your own":
    "Oder eigenen Grund eingeben",
  "Duplicate tap":
    "Doppeltes Stempeln",
  "Tapped by mistake":
    "Versehentlich gestempelt",
  "Not a real shift":
    "Keine echte Schicht",
  "Removed {name}'s shift":
    "Schicht von {name} entfernt",
  "Remove this shift?":
    "Diese Schicht entfernen?",
  "{name}, {date} {from} – {to}. It stays in the records, crossed out, and no longer counts. See it again with “Show removed shifts”.":
    "{name}, {date} {from} – {to}. Sie bleibt durchgestrichen in den Unterlagen und zählt nicht mehr. Sie sehen sie wieder mit „Entfernte Schichten anzeigen“.",
  "Removing…":
    "Wird entfernt …",
  "Busy evening":
    "Viel los am Abend",
  "Private party":
    "Private Feier",
  "Staff shortage":
    "Personalmangel",
  "Event":
    "Veranstaltung",
  "Confirmed {name}'s long day":
    "Langen Tag von {name} bestätigt",
  "{name}: {duration} on {day}":
    "{name}: {duration} am {day}",
  "Still clocked in, so this day isn't finished yet. Check it after they clock out.":
    "Noch eingestempelt, der Tag ist also noch nicht zu Ende. Prüfen Sie ihn nach dem Ausstempeln.",
  "Over the 10-hour daily limit. Check the times below. If they are right, write why it happened and confirm. Nothing is cut or changed.":
    "Über der 10-Stunden-Tagesgrenze. Prüfen Sie die Zeiten unten. Wenn sie stimmen, schreiben Sie, warum es dazu kam, und bestätigen Sie. Es wird nichts gekürzt oder geändert.",
  "no clock-out time yet":
    "noch keine Ausstempelzeit",
  "Breaks (incl. legal minimum)":
    "Pausen (inkl. gesetzliches Minimum)",
  "Finished so far":
    "Bisher beendet",
  "Working time":
    "Arbeitszeit",
  "A time is wrong (e.g. forgot to clock out)? Don't confirm: <a>fix the times on the Timesheet</a> first.":
    "Eine Zeit stimmt nicht (z. B. Ausstempeln vergessen)? Nicht bestätigen: <a>Korrigieren Sie zuerst die Zeiten im Stundenzettel</a>.",
  "Times are right, confirm":
    "Zeiten stimmen, bestätigen",
  "timesheet":
    "stundenzettel",
  "to":
    "bis",
  "Shifts":
    "Schichten",
  "Paid hours":
    "Bezahlte Stunden",
  "How":
    "Art",
  "The start date must be before the end date":
    "Das Startdatum muss vor dem Enddatum liegen",
  "Pick a range of 3 months or less":
    "Wählen Sie einen Zeitraum von höchstens 3 Monaten",
  "They are still clocked in on this day. Check the day after they clock out.":
    "Die Person ist an diesem Tag noch eingestempelt. Prüfen Sie den Tag nach dem Ausstempeln.",
  "This day isn't over 10 hours, so there's nothing to confirm.":
    "Dieser Tag hat nicht mehr als 10 Stunden, es gibt also nichts zu bestätigen.",
  "The times of this day changed while you were looking. Close and look again.":
    "Die Zeiten dieses Tages haben sich geändert, während Sie hingesehen haben. Schließen Sie und sehen Sie noch einmal nach.",
  "{label}: {time} happens twice that night (the clocks go back). Pick which one.":
    "{label}: {time} kommt in dieser Nacht zweimal vor (die Uhren werden zurückgestellt). Wählen Sie eine.",
  "{label}: that time doesn't exist (the clocks change that night) or isn't valid":
    "{label}: Diese Uhrzeit gibt es nicht (Zeitumstellung in dieser Nacht) oder sie ist ungültig",
  "Write a reason (at least 3 characters)":
    "Schreiben Sie einen Grund (mindestens 3 Zeichen)",
  "Keep the reason under 200 characters":
    "Halten Sie den Grund unter 200 Zeichen",
  "Clock-in can't be in the future":
    "Das Einstempeln darf nicht in der Zukunft liegen",
  "Clock-out can't be in the future":
    "Das Ausstempeln darf nicht in der Zukunft liegen",
  "A shift without a clock-out time can't have started more than 12 hours ago. Add the clock-out time.":
    "Eine Schicht ohne Ausstempelzeit darf nicht vor mehr als 12 Stunden begonnen haben. Tragen Sie die Ausstempelzeit nach.",
  "This person is still clocked in on another shift. Add that clock-out time first.":
    "Diese Person ist noch in einer anderen Schicht eingestempelt. Tragen Sie zuerst deren Ausstempelzeit nach.",
  "{label}: {time} isn't inside the shift ({from}–{to}).":
    "{label}: {time} liegt nicht innerhalb der Schicht ({from}–{to}).",
  "That's too many breaks for one shift":
    "Das sind zu viele Pausen für eine Schicht",
  "{label}: add when the break ended.":
    "{label}: Tragen Sie ein, wann die Pause endete.",
  "{label}: only the last break can still be running.":
    "{label}: Nur die letzte Pause kann noch laufen.",
  "{label}: a break must be at least 1 minute.":
    "{label}: Eine Pause muss mindestens 1 Minute dauern.",
  "Breaks overlap ({a} and {b}). Change one of them.":
    "Pausen überschneiden sich ({a} und {b}). Ändern Sie eine davon.",
  "The break at {time} is outside the new times. Change the breaks too.":
    "Die Pause um {time} liegt außerhalb der neuen Zeiten. Ändern Sie auch die Pausen.",
  "Declared break: whole minutes from 0 to 240":
    "Angegebene Pause: ganze Minuten von 0 bis 240",
  "Declared break: only for a shift with a clock-out time":
    "Angegebene Pause: nur für eine Schicht mit Ausstempelzeit",
  "Declared break: must be shorter than the shift":
    "Angegebene Pause: muss kürzer sein als die Schicht",
  "This shift isn't there any more. Close and look again.":
    "Diese Schicht gibt es nicht mehr. Schließen Sie und sehen Sie noch einmal nach.",
  "This shift was removed and can't be changed":
    "Diese Schicht wurde entfernt und kann nicht geändert werden",
  "This shift changed while you were editing (for example, they tapped out). Close and look again.":
    "Diese Schicht hat sich geändert, während Sie sie bearbeitet haben (zum Beispiel hat die Person ausgestempelt). Schließen Sie und sehen Sie noch einmal nach.",
  "Their breaks changed while you were editing (for example, they tapped a break). Close and look again.":
    "Die Pausen haben sich geändert, während Sie bearbeitet haben (zum Beispiel hat die Person eine Pause gestempelt). Schließen Sie und sehen Sie noch einmal nach.",
  "This person isn't in the staff list any more":
    "Diese Person steht nicht mehr auf der Personalliste",
  "Not signed in":
    "Nicht angemeldet",
  "Name is required":
    "Ein Name ist erforderlich",
  "Name is too long (max 80 characters)":
    "Der Name ist zu lang (höchstens 80 Zeichen)",
  "Enter a valid email address":
    "Geben Sie eine gültige E-Mail-Adresse ein",
  "{name} already uses this email":
    "{name} verwendet diese E-Mail bereits",
  "You can't take away your own admin access":
    "Sie können sich Ihren eigenen Admin-Zugang nicht entziehen",
  "You can't deactivate yourself":
    "Sie können sich nicht selbst deaktivieren",
  "Give the place a name, e.g. Hotel":
    "Geben Sie dem Ort einen Namen, z. B. Hotel",
  "Keep the name under 40 characters":
    "Halten Sie den Namen unter 40 Zeichen",
  "There is already a place called {name}":
    "Es gibt bereits einen Ort namens {name}",
  "At most {n} places":
    "Höchstens {n} Orte",
  "Place not found":
    "Ort nicht gefunden",
  "Shift management":
    "Schichtmanagement",
  "Shift":
    "Schicht",
  "not worked":
    "nicht gearbeitet",
  "Good to know":
    "Gut zu wissen",
  "To clock in or out, hold your phone on the sticker at the entrance.":
    "Zum Ein- oder Ausstempeln halten Sie Ihr Handy an den Sticker am Eingang.",
  "Forgot to tap? Tell your manager. They can add the time.":
    "Stempeln vergessen? Sagen Sie es Ihrer Leitung. Sie kann die Zeit nachtragen.",
  "About":
    "Über die App",
  "Swipe a table sideways to see status and Edit.":
    "Tabelle seitlich wischen, um Status und Bearbeiten zu sehen.",
  "Missed":
    "Verpasst",
  "missed":
    "verpasst",
  "Worked as planned":
    "Wie geplant gearbeitet",
  "Worked, not planned":
    "Gearbeitet, nicht geplant",
  "Needs re-planning":
    "Muss neu geplant werden",
  "Download report":
    "Bericht herunterladen",
  "Planned {times}":
    "Geplant {times}",
  "No clock-out":
    "Nicht ausgestempelt",
  "nobody clocked in":
    "niemand eingestempelt",
  "not planned":
    "ungeplant",
  "Report downloaded":
    "Bericht heruntergeladen",
  "From which day to which day do you need the report?":
    "Von welchem Tag bis zu welchem Tag brauchen Sie den Bericht?",
  "One Excel file: planned shifts, clock-ins and clock-outs, breaks, missed shifts, changes by admins and days over 10 hours, in time order.":
    "Eine Excel-Datei: geplante Schichten, Ein- und Ausstempeln, Pausen, verpasste Schichten, Änderungen durch Admins und Tage über 10 Stunden, in zeitlicher Reihenfolge.",
  "Download":
    "Herunterladen",
  "Planned shift to open end (about {end})":
    "Geplante Schicht bis offenes Ende (etwa {end})",
  "Planned shift until {end}":
    "Geplante Schicht bis {end}",
  "Clock-in added by hand":
    "Einstempeln von Hand nachgetragen",
  "Clock-out added by hand":
    "Ausstempeln von Hand nachgetragen",
  "Break ended":
    "Pause beendet",
  "Shift added by {by}: “{reason}”":
    "Schicht von {by} hinzugefügt: „{reason}“",
  "Shift changed by {by}: “{reason}”":
    "Schicht von {by} geändert: „{reason}“",
  "Shift removed by {by}: “{reason}”":
    "Schicht von {by} entfernt: „{reason}“",
  "Planned shift missed: nobody clocked in":
    "Geplante Schicht verpasst: niemand hat eingestempelt",
  "Marked not coming by {by}: “{reason}”":
    "Von {by} als „kommt nicht“ markiert: „{reason}“",
  "Day over 10 hours ({duration}), checked by {by}: “{reason}”":
    "Tag über 10 Stunden ({duration}), geprüft von {by}: „{reason}“",
  "Day over 10 hours ({duration}), not checked yet":
    "Tag über 10 Stunden ({duration}), noch nicht geprüft",
  "report":
    "bericht",
  "Timeline":
    "Verlauf",
  "Report · {range} · times in Berlin time":
    "Bericht · {range} · Zeiten in Berliner Zeit",
  "What happened":
    "Was passiert ist",
  "Flag":
    "Markierung",
  "CHECK":
    "PRÜFEN",
  "Overview":
    "Übersicht",
  "Overview · {range}":
    "Übersicht · {range}",
  "Planned shifts":
    "Geplante Schichten",
  "Days over 10h":
    "Tage über 10h",
  "Light green = planned. Solid green = worked. Dashed red = missed (nobody clocked in). Black outline = worked, not planned. Orange = needs re-planning: the person is sick, on vacation or otherwise not working right now, or the shift is marked “Not coming” (the word is on the shift).":
    "Hellgrün = geplant. Dunkelgrün = gearbeitet. Rot gestrichelt = verpasst (niemand hat eingestempelt). Schwarzer Rand = gearbeitet, nicht geplant. Orange = muss neu geplant werden: Die Person ist krank, im Urlaub oder arbeitet derzeit nicht, oder die Schicht ist als „Kommt nicht“ markiert (das Wort steht auf der Schicht).",
  "Last 7 days":
    "Letzte 7 Tage",
  "Quick ranges":
    "Schnellauswahl Zeitraum",
  "Now choose the last day.":
    "Wählen Sie jetzt den letzten Tag.",
  "Choose the first day, then the last day.":
    "Wählen Sie den ersten Tag, dann den letzten Tag.",
  "confirmed: “{reason}”":
    "bestätigt: „{reason}“",
  "My shifts":
    "Meine Schichten",
  "See my shifts":
    "Meine Schichten ansehen",
  // Worker calendar: one state per day (2026-11-17)
  "all good":
    "alles in Ordnung",
  "All good":
    "Alles in Ordnung",
  "missed shift":
    "verpasste Schicht",
  "over 10 hours":
    "über 10 Stunden",
  "clocked in now":
    "gerade eingestempelt",
  "Not worked":
    "Nicht gearbeitet",
  "Something's off (tap the day)":
    "Etwas stimmt nicht (Tag antippen)",
  "No clock-out (clocked in {time}). Your manager will fix it.":
    "Nicht ausgestempelt (eingestempelt {time}). Ihre Leitung korrigiert das.",
  "Worked {from}–{to} · {duration}":
    "Gearbeitet {from}–{to} · {duration}",
  "Over 10 hours ({duration}). Your manager will check it.":
    "Über 10 Stunden ({duration}). Ihre Leitung prüft das.",
  "Total time worked": "Gesamte Arbeitszeit",
  "Tomorrow": "Morgen",
  "in {m}m": "in {m} Min.",
  "in {h}h": "in {h} Std.",
  "in {h}h {m}m": "in {h} Std. {m} Min.",
  "in {n} day": "in {n} Tag",
  "in {n} days": "in {n} Tagen",
  "Good morning": "Guten Morgen",
  "Good afternoon": "Guten Tag",
  "Good evening": "Guten Abend",
  "Hello": "Hallo",
  "Good morning, {name}": "Guten Morgen, {name}",
  "Good afternoon, {name}": "Guten Tag, {name}",
  "Good evening, {name}": "Guten Abend, {name}",
  "Hello, {name}": "Hallo, {name}",
  "Last out today at {time}": "Zuletzt ausgestempelt heute um {time}",
  "Last out yesterday at {time}": "Zuletzt ausgestempelt gestern um {time}",
  "Show my clock-in receipt": "Meinen Einstempel-Beleg anzeigen",
  "Next shift · {when}": "Nächste Schicht · {when}",
  "Password": "Passwort",
  "Type the password to replace the link.": "Geben Sie das Passwort ein, um den Link zu ersetzen.",
  "Wrong password. The link was not replaced.": "Falsches Passwort. Der Link wurde nicht ersetzt.",
  "Started earlier?": "Früher angefangen?",
  "Your manager confirmed your start at {time}.": "Ihre Leitung hat Ihren Beginn um {time} bestätigt.",
  "Your manager kept your tap-in time. Ask them if this is wrong.": "Ihre Leitung hat Ihre Einstempelzeit beibehalten. Fragen Sie nach, wenn das nicht stimmt.",
  "Sent: you started at {time}. Your hours change once your manager confirms it.": "Gesendet: Sie haben um {time} angefangen. Ihre Stunden ändern sich, sobald Ihre Leitung es bestätigt.",
  "You were planned from {time}. If you started earlier and forgot to tap, say when.": "Sie waren ab {time} eingeplant. Wenn Sie früher angefangen und das Stempeln vergessen haben, sagen Sie, wann.",
  "If you started earlier and forgot to tap, say when.": "Wenn Sie früher angefangen und das Stempeln vergessen haben, sagen Sie, wann.",
  "I started at {time}": "Ich habe um {time} angefangen",
  "Another time": "Andere Uhrzeit",
  "Type the time as HH:mm, e.g. 10:00.": "Geben Sie die Uhrzeit als HH:mm ein, z. B. 10:00.",
  "I started at": "Angefangen um",
  "Send": "Senden",
  "Forgot to tap in; start time asked by them, confirmed": "Einstempeln vergessen; Beginn auf eigene Angabe bestätigt",
  "{name}'s start is now {time}.": "{name} beginnt jetzt um {time}.",
  "Kept {name}'s tap-in time ({time}).": "Einstempelzeit von {name} beibehalten ({time}).",
  "Tapped in at <b>{tapped}</b>, says they started at <b>{asked}</b> (planned {planned})": "Eingestempelt um <b>{tapped}</b>, gibt Beginn um <b>{asked}</b> an (geplant {planned})",
  "Tapped in at <b>{tapped}</b>, says they started at <b>{asked}</b>": "Eingestempelt um <b>{tapped}</b>, gibt Beginn um <b>{asked}</b> an",
  "Keep {name}'s tap-in time": "Einstempelzeit von {name} beibehalten",
  "Keep tap-in": "Einstempelzeit lassen",
  "Confirm {name} started at {time}": "Bestätigen, dass {name} um {time} angefangen hat",
  "Confirm {time}": "{time} bestätigen",
  "Says started {time}": "Beginn {time} angegeben",
  "This shift is already finished. Tell your manager when you started.": "Diese Schicht ist schon beendet. Sagen Sie Ihrer Leitung, wann Sie angefangen haben.",
  "Your manager has already looked at this shift. Tell them when you started.": "Ihre Leitung hat sich diese Schicht schon angesehen. Sagen Sie ihr, wann Sie angefangen haben.",
  "That time doesn't exist (the clocks change that night).": "Diese Uhrzeit gibt es nicht (in dieser Nacht wird die Uhr umgestellt).",
  "Pick a time before you tapped in.": "Wählen Sie eine Uhrzeit vor Ihrem Einstempeln.",
  "That is more than 12 hours before you tapped in. Tell your manager.": "Das ist mehr als 12 Stunden vor Ihrem Einstempeln. Sagen Sie es Ihrer Leitung.",
  "That overlaps an earlier shift of yours. Tell your manager.": "Das überschneidet sich mit einer früheren Schicht. Sagen Sie es Ihrer Leitung.",
  "Someone has already answered this request.": "Diese Anfrage wurde schon beantwortet.",
  "This shift changed while you were looking. Close and look again.": "Diese Schicht hat sich inzwischen geändert. Schließen und noch einmal ansehen.",
  "The photo didn't arrive. Try again.": "Das Foto ist nicht angekommen. Bitte noch einmal versuchen.",
  "Photo of paper sheet": "Papierzettel fotografieren",
  "Photo of the paper timesheet": "Foto des Papier-Stundenzettels",
  "Pick a period of up to 3 months first.": "Wählen Sie zuerst einen Zeitraum von höchstens 3 Monaten.",
  "That file isn't a photo.": "Diese Datei ist kein Foto.",
  "That photo is too big (over 15 MB).": "Das Foto ist zu groß (über 15 MB).",
  "Together": "Zusammen",
  // Change work place (2026-11-23)
  "Change work place": "Arbeitsort ändern",
  "Change work place (now {place})": "Arbeitsort ändern (jetzt {place})",
  "{who}, {when}. Only the place changes.": "{who}, {when}. Nur der Arbeitsort ändert sich.",
  "Work place": "Arbeitsort",
  "Move shift": "Schicht verschieben",
  "Moved {who}'s shift to {place}": "Schicht von {who} nach {place} verschoben",
  // The bell (2026-11-23)
  "Notifications": "Benachrichtigungen",
  "Notifications, {n} new": "Benachrichtigungen, {n} neu",
  "{n} new": "{n} neu",
  "New": "Neu",
  "Nothing yet. When someone plans, changes or removes one of your shifts, it shows up here.":
    "Noch nichts. Wenn jemand eine Ihrer Schichten plant, ändert oder entfernt, sehen Sie es hier.",
  "Shift planned": "Schicht geplant",
  "Shift changed": "Schicht geändert",
  "Shift removed": "Schicht entfernt",
  "{name} planned you at {place}.": "{name} hat Sie eingeplant: {place}.",
  "{name} changed it. Now at {place}.": "{name} hat sie geändert. Jetzt: {place}.",
  "{name} took it off the schedule.": "{name} hat sie aus dem Dienstplan genommen.",
  "New shift: {when} at {place}": "Neue Schicht: {when}, {place}",
  "Shift changed: {when} at {place}": "Schicht geändert: {when}, {place}",
  "Shift removed: {when}": "Schicht entfernt: {when}",
  "{n} change to your shifts": "{n} Änderung an Ihren Schichten",
  "{n} changes to your shifts": "{n} Änderungen an Ihren Schichten",
  "Just now": "Gerade eben",
  "{n} min ago": "vor {n} Min.",
  "{n} hour ago": "vor {n} Stunde",
  "{n} hours ago": "vor {n} Stunden",
};
