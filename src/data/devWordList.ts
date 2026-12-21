/**
 * DEVELOPMENT FIXTURE — NOT the production word list.
 *
 * A small hand-written list so the engine, tests and the dev build can run before
 * the licensed production dataset arrives. Words are grouped by length and
 * every group is checked by tests. Do not ship this as the game's vocabulary.
 */
import type { DailySchedule } from '@/game/daily';
import type { DictionarySource } from '@/game/dictionary';

export const DEV_WORD_LIST_VERSION = 'dev-fixture-1';

export const DEV_ANSWERS_BY_LENGTH: Readonly<Record<number, readonly string[]>> = {
  3: ['OWL', 'SKY', 'SUN', 'MAP', 'INK', 'FOX', 'ART', 'JOY', 'KEY', 'BEE'],
  4: ['GLOW', 'LAMP', 'GOLD', 'MOON', 'LEAF', 'WAVE', 'BOOK', 'STAR', 'TREE', 'SEED'],
  5: ['BLOOM', 'APPLE', 'OCEAN', 'SPARK', 'LIGHT', 'HEART', 'RIVER', 'CLOUD', 'DREAM', 'STONE', 'BRAVE', 'MAGIC', 'PEARL', 'QUIET', 'SMILE', 'TIGER'],
  6: ['GARDEN', 'SILVER', 'ORANGE', 'FOREST', 'BRIDGE', 'CASTLE', 'PLANET', 'WINTER', 'FLOWER', 'THREAD'],
  7: ['LANTERN', 'JOURNEY', 'MYSTERY', 'BALANCE', 'HARMONY', 'RAINBOW', 'COMFORT', 'FREEDOM', 'HORIZON', 'PICTURE'],
  8: ['MOUNTAIN', 'TREASURE', 'FOUNTAIN', 'SUNSHINE', 'DISCOVER', 'ELEPHANT', 'NOTEBOOK', 'SANDWICH', 'TOMORROW', 'MEMORIES'],
  9: ['KNOWLEDGE', 'ADVENTURE', 'BEAUTIFUL', 'CHOCOLATE', 'WONDERFUL', 'BUTTERFLY', 'IMAGINARY', 'TELESCOPE', 'EDUCATION', 'CELEBRATE'],
  10: ['DICTIONARY', 'BASKETBALL', 'IMPORTANCE', 'TRAVELLING', 'GENERATION', 'UNDERSTAND', 'CONVERSION', 'OPERATIONS', 'LITERATURE', 'STRAWBERRY'],
};

/** Extra accepted guesses (not answers) so normal play is possible in development. */
const DEV_EXTRA_GUESSES: readonly string[] = [
  // 3
  'CAT', 'DOG', 'LOW', 'TEA', 'ARE', 'EAR', 'OAK', 'RAT', 'TAR', 'SEA', 'ICE', 'ONE', 'TWO', 'RED', 'BOX', 'ANT', 'AXE', 'HAT', 'PEN', 'CUP',
  // 4
  'LOAD', 'GOAL', 'WOLF', 'BOLT', 'SLOW', 'GLAD', 'BLOW', 'PLAY', 'TIME', 'WORD', 'NOTE', 'RAIN', 'SNOW', 'FIRE', 'BIRD', 'FISH', 'SHIP', 'LAKE', 'HOME', 'WIND', 'BOOM', 'LOOM',
  // 5
  'ROBOT', 'BOOST', 'ALLEY', 'PAPAL', 'LEVEL', 'EERIE', 'BANAL', 'LLAMA', 'SHEEP', 'PEEPS', 'CRANE', 'SLATE', 'AUDIO', 'HOUSE', 'WATER', 'PLANT', 'TRAIN', 'BROOM',
  'BLOOD', 'FLOOR', 'GHOST', 'STORM', 'SHARE', 'STARK', 'SHARP', 'SPARE', 'PARKS', 'SPACE', 'ADIEU', 'ROAST', 'LEMON', 'MELON', 'TOAST', 'MONEY', 'WORLD',
  'GREAT', 'SWEET', 'PIANO', 'RADIO', 'TABLE', 'CHAIR', 'BREAD', 'GRAPE', 'PEACH', 'MOOSE', 'BOOMS', 'LOOMS', 'GLOOM',
  // 6
  'DANGER', 'GRADES', 'BORDER', 'SILENT', 'LISTEN', 'ENLIST', 'STREAM', 'MASTER', 'PLANTS', 'BANANA', 'TOMATO', 'LETTER', 'SECOND', 'ANIMAL',
  // 7
  'CAPTAIN', 'PLANTER', 'RENTALS', 'ANTLERS', 'KITCHEN', 'TEACHER', 'MORNING', 'EVENING', 'LIBRARY', 'COUNTRY',
  // 8
  'PAINTERS', 'CONTAINS', 'PANTRIES', 'HOSPITAL', 'COMPUTER', 'QUESTION', 'BIRTHDAY', 'CHILDREN', 'LANGUAGE',
  // 9
  'ADVANTAGE', 'DANGEROUS', 'BEGINNING', 'CHARACTER', 'COMMUNITY', 'DIFFERENT', 'EVERYBODY', 'GRANDSONS', 'HAPPINESS', 'IMPORTANT',
  // 10
  'ABSOLUTELY', 'BACKGROUND', 'CONFIDENCE', 'DEPARTMENT', 'EVERYTHING', 'FRIENDSHIP', 'GIRLFRIEND', 'HELICOPTER', 'INDUSTRIAL', 'MOTORCYCLE',
];

export const DEV_DICTIONARY_SOURCE: DictionarySource = {
  version: DEV_WORD_LIST_VERSION,
  answers: Object.values(DEV_ANSWERS_BY_LENGTH).flat(),
  acceptedGuesses: DEV_EXTRA_GUESSES,
};

/** Frozen daily order for the fixture (a subset of the 5-letter answers). */
export const DEV_DAILY_SCHEDULE: DailySchedule = {
  version: DEV_WORD_LIST_VERSION,
  words: ['BLOOM', 'SPARK', 'OCEAN', 'LIGHT', 'RIVER', 'CLOUD', 'HEART', 'STONE', 'DREAM', 'APPLE', 'MAGIC', 'BRAVE', 'PEARL', 'QUIET', 'SMILE', 'TIGER'],
};
