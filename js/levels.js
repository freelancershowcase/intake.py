// Week 1 of intake.py. Each shift is plain data plus small check functions.
// Every expected output here was checked against real Python (see tests/check-levels.mjs).

(function () {
  const last = (r) => (r.stdout || '').replace(/\n$/, '');
  const printed = (r) => (r.error ? 'nothing (incident form)' : last(r) || 'nothing');

  function outputRow(r, expected) {
    return { label: 'Printed', expected, actual: printed(r), ok: !r.error && last(r) === expected };
  }

  const LEVELS = [
    {
      id: 's0',
      shift: 0,
      title: 'Induction',
      practice: true,
      concepts: [],
      memo: [
        'Welcome to your first night.',
        'Every task arrives as a memo like this one. It says what to do and what the audit expects to see.',
        'Tonight is practice. Say good evening to the system.',
        'The handbook, on the left of your desk, explains every procedure.',
      ],
      cards: () => [
        {
          id: 'TR-0000',
          kind: 'training',
          date: 'A morning, year unknown',
          feeling: 'calm',
          intensity: 2,
          text: 'A kitchen in the morning. The radio is on. Someone hums along to a song they do not know the words to.',
          note: 'Training sample. Read only.',
        },
      ],
      mode: 'blanks',
      template: 'print({0})',
      chips: ['"good evening"', '"hello, desk 9"'],
      guess: {
        question: 'Stamp a guess. What will the system show?',
        options: [
          { text: 'good evening', test: (r) => !r.error && last(r) === 'good evening' },
          { text: 'hello, desk 9', test: (r) => !r.error && last(r) === 'hello, desk 9' },
          { text: 'An incident form', test: (r) => !!r.error },
        ],
      },
      check: (r) => [{ label: 'Printed', expected: 'a greeting', actual: printed(r), ok: !r.error && last(r).length > 0 }],
      passNote: () =>
        'That is the whole job. Read the memo, read the cards, write the script, stamp a guess, run it, then check the audit. Every shift adds one new procedure, and the handbook gets a new page for it.',
      hints: [
        'pick either strip. both are text, both have quotes, both work.',
        'the quotes tell python where the text starts and where it ends.',
        'print("good evening")',
      ],
      errorHints: {},
      handbook: {
        title: 'What a script is',
        body: [
          'A script is a list of instructions for the computer, one on each line.',
          'Python reads it from the top line down and does exactly what each line says.',
          'print() is the first instruction you need. It shows whatever is inside its brackets.',
          'When Python cannot follow a line, it stops and says why. The clinic prints that on an incident form.',
        ],
        example: 'print("good evening")',
      },
      endNote: [
        'Induction complete.',
        'Rana, desk 4, on office chat:',
        { quote: 'see you tomorrow night. same desk. it is always the same desk' },
      ],
      coach: {
        desk: 'you must be the new one. desk 9. i am rana, desk 4. tap the memo first, the work always starts there',
        afterMemo: 'good. now the tray on the right. those cards are the memories in tonight\'s batch. read them before you touch anything',
        afterCards: 'the monitor is where you write the procedure. it is python. it reads like english with brackets, you will see',
        script: 'pick a strip to finish the line. then stamp a guess. the clinic wants a guess before every run, right or wrong',
        audit: 'approved. that is the job. the handbook explains each procedure and the drawer has a scratch console',
        endshift: 'one more thing. if a sentence on a card ever feels off, tap it. it goes in the notebook in your drawer. keep notes',
      },
    },

    {
      id: 's1',
      shift: 1,
      title: 'Orientation',
      concepts: ['print', 'text in quotes'],
      memo: [
        'Welcome to Intake.',
        'Before you open a patient file, the system needs to know you are at your desk. Sign in by printing this line, exactly as written:',
        { code: 'Desk 9, on shift' },
        'Page 1 of the handbook covers printing.',
      ],
      cards: (name) => [
        {
          id: 'HR-0009',
          kind: 'office',
          date: 'Today',
          feeling: 'none recorded',
          intensity: null,
          text: `Welcome to the team, ${name}. Your desk is 9. The plant came with it.`,
        },
        {
          id: 'TR-0001',
          kind: 'training',
          date: 'Summer, year unknown',
          feeling: 'warm',
          intensity: 3,
          text: 'A red bicycle leaning on a fence. Someone inside the house is calling a name.',
          note: 'Training sample. Do not process.',
        },
      ],
      mode: 'blanks',
      template: 'print({0})',
      chips: ['"Desk 9, on shift"', "'Desk 9, on shift'", 'Desk 9, on shift'],
      guess: {
        question: 'Stamp a guess. What will the system show?',
        options: [
          { text: 'Desk 9, on shift', test: (r) => !r.error && last(r) === 'Desk 9, on shift' },
          { text: '"Desk 9, on shift" with the quotes', test: (r) => !r.error && /["']/.test(last(r)) },
          { text: 'An incident form', test: (r) => !!r.error },
        ],
      },
      check: (r) => [outputRow(r, 'Desk 9, on shift')],
      passNote: (r, code) =>
        code.includes("'")
          ? 'Single quotes and double quotes do the same job. The quotes mark where the text starts and ends; they are never printed.'
          : 'The quotes mark where the text starts and ends. They are never printed. Single quotes would work too.',
      hints: [
        'the sign-in is text, not code. python only treats words as text when they sit inside quotes.',
        'two of the three strips have quotes around them. either of those works.',
        'print("Desk 9, on shift")',
      ],
      errorHints: {
        SyntaxError: 'python read Desk 9 as code and got lost at the comma. text needs quotes around it.',
      },
      handbook: {
        title: 'Printing',
        body: [
          'print() shows whatever is inside the brackets on the screen.',
          'Text has to sit inside quotes, double or single. Python calls a piece of text a string.',
          'Without quotes, Python tries to read the words as code and stops with a SyntaxError.',
        ],
        example: 'print("Good morning")\nprint(\'Good morning\')',
      },
      endNote: [
        'Shift 1 closed.',
        'A sticky note was under your monitor, in handwriting that is not yours:',
        { quote: 'the plant wants water on thursdays. nobody else will remember.' },
      ],
    },

    {
      id: 's2',
      shift: 2,
      title: 'Labels',
      concepts: ['print', 'variables'],
      memo: [
        'From today, every file is labelled in the script before anything else happens to it.',
        'Give the patient number and the intensity a label each, then print both on one line. The audit expects:',
        { code: 'M-0217 8' },
        'Tap strips to add them to your script. Tap a strip in the script to take it out.',
      ],
      cards: () => [
        {
          id: 'M-0217',
          kind: 'patient',
          date: 'November, 3 years ago',
          feeling: 'dread',
          intensity: 8,
          text: 'A hospital corridor at night. The vending machine hums. I am holding two coffees and only one of us drinks coffee.',
          note: 'Name: not on file. Request: dampen.',
        },
      ],
      mode: 'order',
      lines: ['print(patient, intensity)', 'intensity = 8', 'print(Patient, intensity)', 'patient = "M-0217"'],
      guess: {
        question: 'Stamp a guess. What will the script print?',
        options: [
          { text: 'M-0217 8', test: (r) => !r.error && last(r) === 'M-0217 8' },
          { text: 'patient intensity', test: (r) => !r.error && last(r) === 'patient intensity' },
          { text: 'An incident form', test: (r) => !!r.error },
        ],
      },
      check: (r) => [outputRow(r, 'M-0217 8')],
      passNote: () =>
        'A label is a variable. The = sign means "store this under that name", and from then on the name stands in for the value. print() with a comma puts a space between the two.',
      hints: [
        'a label has to exist before anything uses it. python reads your script top to bottom.',
        'one print strip has a capital P. to python, Patient and patient are two different names.',
        'patient = "M-0217"\nintensity = 8\nprint(patient, intensity)',
      ],
      errorHints: {
        NameError: 'python only knows a name once a line has given it one. check the spelling, capitals count. then check the order.',
      },
      handbook: {
        title: 'Labels (variables)',
        body: [
          'name = value stores a value under a name. The name goes on the left.',
          'Names are case sensitive: patient and Patient are different labels.',
          'A label must be set before a line uses it, or Python stops with a NameError.',
          'print(a, b) prints both values with a space between them.',
        ],
        example: 'room = "B-12"\nfloor = 3\nprint(room, floor)',
      },
      endNote: [
        'Shift 2 closed.',
        'Rana, desk 4, on office chat:',
        { quote: 'did yours have a name on it? mine never do. i think that is normal here' },
      ],
    },

    {
      id: 's3',
      shift: 3,
      title: 'Dampening',
      concepts: ['print', 'variables', 'arithmetic'],
      memo: [
        'M-0217 is booked for standard dampening.',
        'Standard dampening halves the intensity. Form 3B accepts whole numbers only. The audit expects:',
        { code: '4' },
      ],
      cards: () => [
        {
          id: 'M-0217',
          kind: 'patient',
          date: 'November, 3 years ago',
          feeling: 'dread',
          intensity: 8,
          text: 'A hospital corridor at night. The vending machine hums. I am holding two coffees and only one of us drinks coffee.',
          note: 'Name: not on file. Booked: standard dampening.',
        },
      ],
      afterCards: () => [
        {
          id: 'M-0217',
          kind: 'processed',
          date: 'November, 3 years ago',
          feeling: 'dread',
          intensity: 4,
          text: 'A hospital corridor at night. The vending machine light is very bright now, brighter than anything else in the hall. I am holding two coffees.',
          note: 'Processed. Brightness is not a field on Form 3B.',
        },
      ],
      mode: 'blanks',
      template: 'intensity = 8\nintensity = intensity {0} 2\nprint(intensity)',
      chips: ['/', '//', '*', '-'],
      guess: {
        question: 'Stamp a guess. What will the script print?',
        options: ['4', '4.0', '16', '6'].map((v) => ({ text: v, test: (r) => !r.error && last(r) === v })),
      },
      check: (r) => {
        const row = outputRow(r, '4');
        if (last(r) === '4.0') row.why = 'Form 3B accepts whole numbers only. 4.0 is a decimal.';
        return [row];
      },
      passNote: () =>
        '// divides and drops anything after the point, so the result stays a whole number. A single / always gives a decimal, even when the answer is round. The second line also reuses a label: the right side is worked out first, then stored back under the same name.',
      hints: [
        'halving is dividing by 2. python has two ways to divide.',
        '/ always gives a decimal, like 4.0. // drops what comes after the point.',
        'intensity = 8\nintensity = intensity // 2\nprint(intensity)',
      ],
      errorHints: {},
      handbook: {
        title: 'Dampening (arithmetic)',
        body: [
          '+ adds, - subtracts, * multiplies.',
          '/ divides and always gives a decimal: 8 / 2 is 4.0.',
          '// divides and drops the decimal part: 8 // 2 is 4, and 7 // 2 is 3.',
          'x = x // 2 works out the right side first, then stores it back in x.',
        ],
        example: 'level = 9\nlevel = level // 2\nprint(level)',
      },
      endNote: [
        'Shift 3 closed.',
        'The card for M-0217 came back from processing.',
        { cards: true },
        'Nobody else on the floor seems to have looked at it twice.',
      ],
    },

    {
      id: 's4',
      shift: 4,
      title: 'Wording',
      concepts: ['print', 'variables', 'text in quotes', 'replace'],
      memo: [
        'Patient M-0342 asked for one word to change on their cards: divorce becomes separation.',
        'Run the standard rewording procedure on card b, then check the audit closely before you sign it off. The audit expects:',
        { code: 'My mother had separated twice before.' },
        'card_a and card_b are already loaded into your script.',
      ],
      cards: () => [
        {
          id: 'M-0342-a',
          kind: 'patient',
          date: 'March, 6 years ago',
          feeling: 'numb',
          intensity: 6,
          text: 'We signed the divorce papers in the kitchen.',
          note: 'card_a',
        },
        {
          id: 'M-0342-b',
          kind: 'patient',
          date: 'Childhood',
          feeling: 'unease',
          intensity: 5,
          text: 'My mother had divorced twice before.',
          note: 'card_b',
        },
      ],
      mode: 'editor',
      setup: 'card_a = "We signed the divorce papers in the kitchen."\ncard_b = "My mother had divorced twice before."',
      starter: 'text = card_b\nnew = text.replace("divorce", "separation")\nprint(new)',
      guess: {
        question: 'Stamp a guess. What will this script print?',
        options: [
          { text: 'My mother had separated twice before.', test: (r) => !r.error && last(r) === 'My mother had separated twice before.' },
          { text: 'My mother had separationd twice before.', test: (r) => !r.error && last(r) === 'My mother had separationd twice before.' },
          { text: 'My mother had divorced twice before.', test: (r) => !r.error && last(r) === 'My mother had divorced twice before.' },
          { text: 'An incident form', test: (r) => !!r.error },
        ],
      },
      check: (r) => {
        const row = outputRow(r, 'My mother had separated twice before.');
        if (last(r).includes('separationd')) row.why = 'The patient now remembers a word that does not exist.';
        return [row];
      },
      bugs: [{ label: 'Replaced more text than intended', seen: (r) => (r.stdout || '').includes('separationd') }],
      passNote: () =>
        'replace() looks for the exact letters you give it, anywhere, even inside a longer word. That is how "divorce" matched the start of "divorced" and left a d behind. It also hands back a new string and leaves the original alone, which is why the result goes into new.',
      hints: [
        'look at the end of the word in the printout. replace matched part of a longer word.',
        'replace the whole word that is on the card, divorced, with a whole word that fits the sentence.',
        'text = card_b\nnew = text.replace("divorced", "separated")\nprint(new)',
      ],
      errorHints: {
        SyntaxError: 'a quote or bracket is open somewhere. count them, every one needs a partner.',
        NameError: 'check the label names. card_b has an underscore, and capitals count.',
        AttributeError: 'check the spelling of replace, and the dot before it.',
      },
      handbook: {
        title: 'Rewording (replace)',
        body: [
          'text.replace(old, new) gives back a copy of text with every old swapped for new.',
          'It matches letters, not words, so "cat" also matches inside "category".',
          'It is case sensitive: "Divorce" and "divorce" are different.',
          'The original string does not change. Store the result under a label to keep it.',
        ],
        example: 'note = "a quiet moment"\nprint(note.replace("mom", "dad"))',
      },
      endNote: [
        'Shift 4 closed.',
        'A new request is in your tray for Monday. M-0342 wants the word funeral reworded on every card they have.',
        'They have 31 cards.',
      ],
    },
  ];

  self.LEVELS = LEVELS;
  // Story threads. A thread shows in the notebook once two of its details are pinned.
  // Details match pinned sentences by a phrase. Missed details are never shown to the player.
  const THREADS = [
    { id: 'before', title: 'Someone sat at desk 9 before me.', match: ['previous clerk', 'came with it', 'not yours', 'nobody else will remember', 'always the same desk'] },
    { id: 'names', title: 'Nobody here seems to have a name.', match: ['Welcome to the team', 'Name: not on file', 'mine never do'] },
    { id: 'process', title: 'Processing changes more than the form says.', match: ['very bright now', 'not a field', 'looked at it twice'] },
    { id: 'more', title: 'One patient keeps asking for more.', match: ['funeral', '31 cards'] },
  ];
  self.THREADS = THREADS;

})();
