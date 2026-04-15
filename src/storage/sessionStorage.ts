import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "englishSwipeLearning.session.v1";

type SwipeOutcome = "known" | "unknown";
type ReviewMode = "word" | "context" | "complete";

export type PersistedSessionState = {
  deckIds: string[];
  index: number;
  knownCount: number;
  unknownCount: number;
  decisions: Record<string, SwipeOutcome>;
  mode: ReviewMode;
  swipeThreshold?: number;
};

export async function loadSessionState(): Promise<PersistedSessionState | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedSessionState;
    if (!parsed || !Array.isArray(parsed.deckIds)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveSessionState(state: PersistedSessionState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore persistence errors (e.g. storage full / unavailable).
  }
}

export async function clearSessionState(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

