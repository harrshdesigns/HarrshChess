// Hindi for the menus, buttons and headings. A phrase that is not listed stays in English.
const HINDI: Record<string, string> = {
  Play: 'खेलें', Bots: 'बॉट', Puzzles: 'पहेलियाँ', Puzzle: 'पहेली', Openings: 'ओपनिंग', Lessons: 'पाठ', Analysis: 'विश्लेषण',
  'Pass & play': 'दो खिलाड़ी', 'Pass and play': 'दो खिलाड़ी', Editor: 'स्थिति संपादक', History: 'इतिहास', Stats: 'आँकड़े',
  Profile: 'प्रोफ़ाइल', Settings: 'सेटिंग्स', Menu: 'मेनू', Glass: 'ग्लास', 'Light mode': 'हल्का रूप', 'Dark mode': 'गहरा रूप',
  Game: 'खेल', More: 'और', Home: 'मुख्य पृष्ठ', 'Join game': 'खेल में जुड़ें', 'Create game': 'खेल बनाएँ',
  'Play Chess': 'शतरंज खेलें', 'Play a Friend': 'दोस्त के साथ खेलें', 'With a room code': 'रूम कोड से', 'Play Bots': 'बॉट से खेलें',
  'Solve Puzzles': 'पहेलियाँ हल करें', 'Two players, one phone': 'दो खिलाड़ी, एक फ़ोन', 'Join a game': 'खेल में जुड़ें',
  'Your name': 'आपका नाम', 'Room code': 'रूम कोड', Join: 'जुड़ें', Watch: 'देखें', 'Create room': 'रूम बनाएँ', 'Start game': 'खेल शुरू करें',
  Resign: 'हार मानें', 'Sure?': 'पक्का?', 'Offer draw': 'ड्रॉ का प्रस्ताव', Takeback: 'चाल वापस', Rematch: 'फिर खेलें', Abort: 'रद्द करें',
  Hint: 'संकेत', 'New game': 'नया खेल', Skip: 'छोड़ें', Next: 'आगे', 'Next puzzle': 'अगली पहेली', Retry: 'फिर कोशिश', 'Try again': 'फिर कोशिश करें',
  Share: 'साझा करें', 'Game Review': 'खेल की समीक्षा', 'Review moves': 'चालें देखें', Review: 'समीक्षा', Back: 'पीछे', Restart: 'फिर से',
  'Checkmate!': 'शह और मात!', 'Victory!': 'जीत!', Defeat: 'हार', Draw: 'ड्रॉ', 'No moves yet': 'अभी कोई चाल नहीं',
  White: 'सफ़ेद', Black: 'काला', Random: 'कोई भी', 'Puzzle solved': 'पहेली हल हुई', 'Not that move': 'यह चाल नहीं', 'Solved!': 'हल हुई!',
  Practice: 'अभ्यास', 'Daily puzzle': 'आज की पहेली', 'Puzzle rush': 'पहेली दौड़', Tactics: 'युक्तियाँ', Endgames: 'अंतिम खेल',
  'My mistakes': 'मेरी गलतियाँ', 'Practise your mistakes': 'अपनी गलतियों का अभ्यास', 'Back to lessons': 'पाठों पर वापस',
  Look: 'रूप', Backup: 'बैकअप', 'Save backup': 'बैकअप सहेजें', 'Restore from a file': 'फ़ाइल से वापस लाएँ', Appearance: 'दिखावट',
  Dark: 'गहरा', Light: 'हल्का', Board: 'बोर्ड', Pieces: 'मोहरे', 'Animation speed': 'एनिमेशन गति', Language: 'भाषा',
  Sounds: 'ध्वनि', 'Vibration on phones': 'फ़ोन पर कंपन', 'Keep the screen on during a game': 'खेल के दौरान स्क्रीन चालू रखें',
  'Larger text': 'बड़े अक्षर', 'High contrast': 'गहरा कंट्रास्ट', 'Say moves aloud': 'चालें बोलकर सुनाएँ',
  'Board coordinates': 'बोर्ड के निर्देशांक', 'Show legal moves as dots': 'संभव चालें बिंदुओं से दिखाएँ', 'Liquid glass': 'लिक्विड ग्लास',
  'Challenge a friend': 'दोस्त को चुनौती दें', 'Cancel challenge': 'चुनौती रद्द करें', Friends: 'दोस्त', Challenge: 'चुनौती दें', Accept: 'स्वीकार करें', Decline: 'मना करें', 'Add friend': 'दोस्त जोड़ें',
  'Turn on challenges': 'चुनौतियाँ चालू करें', 'Turn off challenges': 'चुनौतियाँ बंद करें', 'Your friend code': 'आपका फ़्रेंड कोड',
  Me: 'मैं', Ladder: 'सीढ़ी', Games: 'खेल', Players: 'खिलाड़ी', Awards: 'पुरस्कार', 'Bot ladder': 'बॉट सीढ़ी', 'Bot rating': 'बॉट रेटिंग',
  'Recent games': 'हाल के खेल', 'Create profile': 'प्रोफ़ाइल बनाएँ', Overview: 'सारांश', Colour: 'रंग', Variant: 'प्रकार', Opening: 'ओपनिंग',
  Import: 'आयात', Beginner: 'शुरुआती', Intermediate: 'मध्यम', Advanced: 'उन्नत', Master: 'मास्टर',
  'Welcome to LAN Chess': 'LAN Chess में आपका स्वागत है', 'Start playing': 'खेलना शुरू करें',
};

/** Text people typed themselves is left alone. */
const SKIP = '.chat-log, .player-name, .who, table.games, [translate="no"]';

function translate(node: Node): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.nodeValue!;
    const hindi = HINDI[text.trim()];
    if (hindi && !node.parentElement?.closest(SKIP)) node.nodeValue = text.replace(text.trim(), hindi);
  } else node.childNodes.forEach(translate);
}

/** Translates what is on screen and whatever appears later. Returns how to stop. */
export function showHindi(): () => void {
  const watcher = new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'characterData') translate(change.target);
      else change.addedNodes.forEach(translate);
    }
  });
  watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
  translate(document.body);
  return () => watcher.disconnect();
}
