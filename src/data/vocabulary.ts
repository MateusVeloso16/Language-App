export type VocabularyCard = {
  id: string;
  sourceWord: string;
  englishMeaning: string;
  exampleSentences: [string, string, string];
};

export const vocabularyDeck: VocabularyCard[] = [
  {
    id: "bola",
    sourceWord: "Bola",
    englishMeaning: "Ball",
    exampleSentences: [
      "The child kicked the ball across the park.",
      "She caught the ball with both hands.",
      "A red ball rolled under the table."
    ]
  },
  {
    id: "ceu",
    sourceWord: "Céu",
    englishMeaning: "Sky",
    exampleSentences: [
      "The sky turned orange at sunset.",
      "There are no clouds in the sky today.",
      "We looked up and saw birds flying across the sky."
    ]
  },
  {
    id: "abacaxi",
    sourceWord: "Abacaxi",
    englishMeaning: "Pineapple",
    exampleSentences: [
      "She added fresh pineapple to the fruit salad.",
      "The pineapple juice was cold and sweet.",
      "We bought a ripe pineapple at the market."
    ]
  },
  {
    id: "biblioteca",
    sourceWord: "Biblioteca",
    englishMeaning: "Library",
    exampleSentences: [
      "He borrowed a history book from the library.",
      "The library is quiet in the morning.",
      "We studied together at the library after class."
    ]
  },
  {
    id: "piso",
    sourceWord: "Piso",
    englishMeaning: "Floor",
    exampleSentences: [
      "Her keys fell on the floor.",
      "The baby is sitting on the floor.",
      "Please keep your bag off the floor."
    ]
  },
  {
    id: "onibus",
    sourceWord: "Ônibus",
    englishMeaning: "Bus",
    exampleSentences: [
      "I take the bus to work every morning.",
      "The bus stopped in front of the station.",
      "We were late because the bus arrived slowly."
    ]
  },
  {
    id: "frio",
    sourceWord: "Frio",
    englishMeaning: "Cold",
    exampleSentences: [
      "The water is too cold to swim in.",
      "It feels cold outside tonight.",
      "He wore a jacket because the wind was cold."
    ]
  },
  {
    id: "sentimento",
    sourceWord: "Sentimento",
    englishMeaning: "Feeling",
    exampleSentences: [
      "She had a strange feeling before the meeting.",
      "That song gives me a peaceful feeling.",
      "He tried to explain his feeling with honest words."
    ]
  },
  {
    id: "abaixar",
    sourceWord: "Abaixar",
    englishMeaning: "To lower",
    exampleSentences: [
      "Please lower your voice in the theater.",
      "They had to lower the price of the tickets.",
      "He lowered the window to get some fresh air."
    ]
  },
  {
    id: "vinganca",
    sourceWord: "Vingança",
    englishMeaning: "Revenge",
    exampleSentences: [
      "The movie is a story about revenge.",
      "He wanted revenge after the unfair loss.",
      "She learned that revenge does not solve everything."
    ]
  }
];
