// The words of every mail, in German and in English (each person picks the language they read, 018 persons.lang).
// The same rules in both: formal and warm, on purpose without content (no wish, chat, event or name). The app itself keeps
// its German menu names, so the English mails name them in German with a short explanation.

export type Lang = 'de' | 'en';
export const pickLang = (value: unknown): Lang => (value === 'en' ? 'en' : 'de');

export interface Words {
  automatic: string;
  unsubscribe: string;
  signed: (festive: boolean) => string;
  code: { subject: (c: string) => string; preheader: (c: string) => string; heading: string; line: string; closing: string; notMine: string };
  invite: { subject: string; preheader: string; heading: string; lines: string[]; button: string; unknown: string };
  announce: { subject: string; preheader: string; heading: string; lines: string[] };
  toApp: string;
  christmas: (soon: boolean) => { subject: string; preheader: string; lines: string[]; closing: string };
  remind: (soon: boolean) => { subject: string; preheader: string; heading: string; lines: string[] };
}

export const WORDS: Record<Lang, Words> = {
  de: {
    automatic: 'Diese Mail kommt automatisch von eurer Wunschliste.',
    unsubscribe: 'Keine Mails mehr? In der App unter „Termine“ kannst du deine Adresse jederzeit löschen.',
    signed: (festive) => (festive ? 'Mit festlichen Grüßen, deine Wunschliste' : 'Mit herzlichen Grüßen, deine Wunschliste'),
    code: {
      subject: (c) => `Dein Code für die Wunschliste: ${c}`,
      preheader: (c) => `Dein Bestätigungscode: ${c}. Er ist 15 Minuten gültig.`,
      heading: 'Bitte bestätige deine Adresse',
      line: 'Damit unsere Nachrichten dich zuverlässig erreichen, bitten wir dich, deine Adresse kurz zu bestätigen. Gib dazu bitte den folgenden Code in der Wunschliste ein.',
      closing: 'Der Code ist 15 Minuten gültig. Danach kannst du in der App jederzeit einen neuen anfordern.',
      notMine: 'Du hast keinen Code angefordert? Dann kannst du diese Mail unbeachtet lassen.',
    },
    invite: {
      subject: 'Einladung zur Wunschliste',
      preheader: 'Für dich ist ein Platz an der gemeinsamen Wunschliste deiner Familie reserviert.',
      heading: 'Einladung zur Wunschliste',
      lines: [
        'Jemand aus deiner Familie hat für dich einen Platz an der gemeinsamen Wunschliste reserviert. Wir freuen uns, dich herzlich dazu einzuladen.',
        'Dort hält jeder seine Wünsche fest. Wer etwas schenken möchte, reserviert es im Stillen, und jede Überraschung bleibt eine Überraschung.',
        'Um deinen Platz einzunehmen, öffne bitte den Link und trage deinen Namen ein. Sobald dich jemand aus der Gruppe bestätigt hat, bist du dabei.',
      ],
      button: 'Platz einnehmen',
      unknown: 'Du weißt nicht, von wem diese Einladung kommt? Dann kannst du sie unbeachtet lassen, es geschieht nichts.',
    },
    announce: {
      subject: 'Ein neuer Termin in deiner Gruppe',
      preheader: 'In deiner Gruppe wurde ein neuer Termin eingetragen.',
      heading: 'Ein neuer Termin steht an',
      lines: [
        'In deiner Gruppe wurde ein neuer Termin eingetragen.',
        'Anlass und Datum findest du in der Wunschliste. Damit keine Überraschung verraten wird, nennt diese Mail bewusst keine Einzelheiten. Gern kannst du schon jetzt einen Blick in die Listen werfen.',
      ],
    },
    toApp: 'Zur Wunschliste',
    christmas: (soon) => (soon
      ? {
        subject: 'In einer Woche ist Weihnachten',
        preheader: 'Eine weihnachtliche Erinnerung: Das Fest ist nah.',
        lines: ['Wir möchten dich daran erinnern, dass in einer Woche Weihnachten ist.',
          'Falls dir noch ein Geschenk fehlt, ist jetzt ein guter Zeitpunkt für einen Blick in die Wunschliste, damit zum Fest alles bereitliegt.'],
        closing: 'Frohe Festtage wünscht dir deine Wunschliste',
      }
      : {
        subject: 'In drei Wochen ist Weihnachten',
        preheader: 'Eine weihnachtliche Erinnerung aus deiner Gruppe.',
        lines: ['Wir möchten dich daran erinnern, dass in drei Wochen Weihnachten ist.',
          'Jetzt ist eine schöne Zeit, in Ruhe nach dem passenden Geschenk zu suchen. Was sich die anderen wünschen, findest du in der Wunschliste.'],
        closing: 'Eine besinnliche Adventszeit wünscht dir deine Wunschliste',
      }),
    remind: (soon) => (soon
      ? {
        subject: 'Nur noch eine Woche',
        preheader: 'Eine Erinnerung: Der Termin in deiner Gruppe ist in einer Woche.',
        heading: 'In einer Woche ist es so weit',
        lines: ['Wir möchten dich daran erinnern, dass der Termin in deiner Gruppe in einer Woche ansteht.',
          'Falls du noch ein Geschenk suchst, ist jetzt ein guter Zeitpunkt für einen Blick in die Wunschliste.'],
      }
      : {
        subject: 'Noch drei Wochen',
        preheader: 'Eine Erinnerung an den nächsten Termin in deiner Gruppe.',
        heading: 'In drei Wochen ist es so weit',
        lines: ['Wir möchten dich daran erinnern, dass in deiner Gruppe in drei Wochen ein Termin ansteht.',
          'So bleibt genügend Zeit, in Ruhe ein passendes Geschenk zu wählen. Was sich die anderen wünschen, findest du in der Wunschliste.'],
      }),
  },
  en: {
    automatic: 'This email is sent automatically by your Wunschliste.',
    unsubscribe: 'No more emails? You can delete your address at any time in the app under “Termine” (dates).',
    signed: (festive) => (festive ? 'With festive greetings, your Wunschliste' : 'With warm regards, your Wunschliste'),
    code: {
      subject: (c) => `Your code for the Wunschliste: ${c}`,
      preheader: (c) => `Your confirmation code: ${c}. It is valid for 15 minutes.`,
      heading: 'Please confirm your address',
      line: 'So that our messages reliably reach you, we kindly ask you to confirm your address. Please enter the following code in the Wunschliste.',
      closing: 'The code is valid for 15 minutes. After that, you can request a new one in the app at any time.',
      notMine: 'You did not ask for a code? Then you can simply ignore this email.',
    },
    invite: {
      subject: 'Invitation to the Wunschliste',
      preheader: 'A place at your family’s shared wish list has been reserved for you.',
      heading: 'Invitation to the Wunschliste',
      lines: [
        'Someone in your family has reserved a place for you at the shared wish list. We are delighted to invite you warmly.',
        'There, everyone keeps their wishes. Whoever would like to give something reserves it quietly, so every surprise stays a surprise.',
        'To take your place, please open the link and enter your name. As soon as someone in the group has confirmed you, you are in.',
      ],
      button: 'Take your place',
      unknown: 'You do not know who this invitation is from? Then you can ignore it; nothing will happen.',
    },
    announce: {
      subject: 'A new date in your group',
      preheader: 'A new date has been added in your group.',
      heading: 'A new date is coming up',
      lines: [
        'A new date has been added in your group.',
        'You will find the occasion and the day in the Wunschliste. So that no surprise is given away, this email deliberately gives no details. Feel free to have a look at the lists already.',
      ],
    },
    toApp: 'Open the Wunschliste',
    christmas: (soon) => (soon
      ? {
        subject: 'Christmas is one week away',
        preheader: 'A festive reminder: the holidays are near.',
        lines: ['We would like to remind you that Christmas is one week away.',
          'If you are still missing a present, now is a good time to look at the Wunschliste, so that everything is ready for the holidays.'],
        closing: 'Happy holidays from your Wunschliste',
      }
      : {
        subject: 'Christmas is three weeks away',
        preheader: 'A festive reminder from your group.',
        lines: ['We would like to remind you that Christmas is three weeks away.',
          'Now is a lovely time to look for the right present at leisure. You will find what the others wish for in the Wunschliste.'],
        closing: 'Wishing you a peaceful Advent season, your Wunschliste',
      }),
    remind: (soon) => (soon
      ? {
        subject: 'Only one week to go',
        preheader: 'A reminder: the date in your group is one week away.',
        heading: 'One week to go',
        lines: ['We would like to remind you that the date in your group is one week away.',
          'If you are still looking for a present, now is a good time to look at the Wunschliste.'],
      }
      : {
        subject: 'Three weeks to go',
        preheader: 'A reminder of the next date in your group.',
        heading: 'Three weeks to go',
        lines: ['We would like to remind you that a date in your group is three weeks away.',
          'That leaves enough time to choose a fitting present at leisure. You will find what the others wish for in the Wunschliste.'],
      }),
  },
};
