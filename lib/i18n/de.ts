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
  "You didn't clock out on {day} (in since {time}). Tell your manager what time you left.":
    "Sie haben sich am {day} nicht ausgestempelt (eingestempelt seit {time}). Sagen Sie Ihrer Leitung, um wie viel Uhr Sie gegangen sind.",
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
  "Minutes · over 6 hours the law needs a 30-min break; what's missing is taken off":
    "Minuten · bei über 6 Stunden verlangt das Gesetz 30 Minuten Pause; was fehlt, wird abgezogen",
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
  "See my hours":
    "Meine Stunden ansehen",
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
  "Last 6 weeks":
    "Letzte 6 Wochen",
  "No worked shifts in the last 6 weeks.":
    "Keine gearbeiteten Schichten in den letzten 6 Wochen.",
  "Today":
    "Heute",
  "worked":
    "gearbeitet",
  "now":
    "jetzt",
  "no clock-out":
    "kein Ausstempeln",
  "+{min} min by law":
    "+{min} Min. gesetzlich",
  "+1 day":
    "+1 Tag",
  "Hide the full reason":
    "Vollständigen Grund ausblenden",
  "Show the full reason":
    "Vollständigen Grund anzeigen",
  "Hide":
    "Ausblenden",
  "Show all":
    "Alles anzeigen",
  "Over 10h":
    "Über 10 Std.",
  "Added by hand":
    "Von Hand hinzugefügt",
  "Edited":
    "Bearbeitet",
  "Breaks {parts} · {duration} not paid":
    "Pausen {parts} · {duration} unbezahlt",
  "Added by your manager: “{reason}”":
    "Von Ihrer Leitung hinzugefügt: „{reason}“",
  "Changed by your manager: “{reason}”":
    "Von Ihrer Leitung geändert: „{reason}“",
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
    "{min} Min. Pause",
  "not clocked out":
    "nicht ausgestempelt",
  "{duration} break, not paid":
    "{duration} Pause, unbezahlt",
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
  "To change your name or email, ask the owner.":
    "Um Ihren Namen oder Ihre E-Mail-Adresse zu ändern, fragen Sie die Geschäftsleitung.",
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
};
