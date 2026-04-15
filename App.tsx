import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View
} from "react-native";

import { vocabularyDeck, type VocabularyCard } from "./src/data/vocabulary";
import { loadSessionState, saveSessionState, type PersistedSessionState } from "./src/storage/sessionStorage";

type SwipeOutcome = "known" | "unknown";
type ReviewMode = "word" | "context" | "complete";
type AppScreen = "deck" | "stats" | "settings";

const SWIPE_OUT_DURATION = 220;

const shuffleDeck = (deck: VocabularyCard[]) => {
  const clonedDeck = [...deck];

  for (let index = clonedDeck.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [clonedDeck[index], clonedDeck[swapIndex]] = [clonedDeck[swapIndex], clonedDeck[index]];
  }

  return clonedDeck;
};

const createSession = () => {
  const deck = shuffleDeck(vocabularyDeck);

  return {
    deck,
    index: 0,
    knownCount: 0,
    unknownCount: 0,
    decisions: {} as Record<string, SwipeOutcome>
  };
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const SENSITIVITY_LEVELS = [
  { label: "High", threshold: 95 },
  { label: "Medium", threshold: 120 },
  { label: "Low", threshold: 160 }
] as const;

const getSensitivityIndex = (threshold: number) => {
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < SENSITIVITY_LEVELS.length; i += 1) {
    const distance = Math.abs(SENSITIVITY_LEVELS[i].threshold - threshold);
    if (distance < bestDistance) {
      bestIndex = i;
      bestDistance = distance;
    }
  }

  return bestIndex;
};

export default function App() {
  const { width } = useWindowDimensions();
  const responsiveTitleSize = Math.round(clamp(width / 11, 26, 34));
  const responsiveTitleLineHeight = Math.round(responsiveTitleSize * 1.15);
  const [{ deck, index, knownCount, unknownCount, decisions }, setSession] = useState(createSession);
  const [mode, setMode] = useState<ReviewMode>("word");
  const [screen, setScreen] = useState<AppScreen>("deck");
  const [swipeThreshold, setSwipeThreshold] = useState(120);
  const [restoreState, setRestoreState] = useState<"idle" | "restoring" | "restored">("idle");
  const [showIntroTitle, setShowIntroTitle] = useState(true);
  const swipePosition = useRef(new Animated.ValueXY()).current;

  const currentCard = deck[index];
  const nextCard = deck[index + 1];
  const cardsRemaining = Math.max(deck.length - index, 0);

  const knowOpacity = swipePosition.x.interpolate({
    inputRange: [0, swipeThreshold],
    outputRange: [0, 1],
    extrapolate: "clamp"
  });

  const learnOpacity = swipePosition.x.interpolate({
    inputRange: [-swipeThreshold, 0],
    outputRange: [1, 0],
    extrapolate: "clamp"
  });

  const rotate = swipePosition.x.interpolate({
    inputRange: [-width, 0, width],
    outputRange: ["-10deg", "0deg", "10deg"]
  });

  const animatedCardStyle = {
    transform: [
      { translateX: swipePosition.x },
      { translateY: swipePosition.y },
      { rotate }
    ]
  };

  const advanceToNextWord = useCallback(() => {
    swipePosition.setValue({ x: 0, y: 0 });

    setSession((previous) => {
      const nextIndex = previous.index + 1;
      setMode(nextIndex >= previous.deck.length ? "complete" : "word");
      return { ...previous, index: nextIndex };
    });
  }, [swipePosition]);

  const handleDecision = useCallback(
    (outcome: SwipeOutcome) => {
      if (!currentCard || mode !== "word") {
        return;
      }

      Vibration.vibrate(10);

      setSession((previous) => ({
        ...previous,
        knownCount: outcome === "known" ? previous.knownCount + 1 : previous.knownCount,
        unknownCount: outcome === "unknown" ? previous.unknownCount + 1 : previous.unknownCount,
        decisions: {
          ...previous.decisions,
          [currentCard.id]: outcome
        }
      }));

      if (outcome === "unknown") {
        Animated.spring(swipePosition, {
          toValue: { x: -18, y: 8 },
          useNativeDriver: false,
          speed: 20,
          bounciness: 10
        }).start(() => {
          swipePosition.setValue({ x: 0, y: 0 });
          setMode("context");
        });

        return;
      }

      Animated.timing(swipePosition, {
        toValue: { x: width + 180, y: 24 },
        duration: SWIPE_OUT_DURATION,
        useNativeDriver: false
      }).start(advanceToNextWord);
    },
    [advanceToNextWord, currentCard, mode, swipePosition, width]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          mode === "word" && (Math.abs(gestureState.dx) > 8 || Math.abs(gestureState.dy) > 8),
        onPanResponderMove: (_, gestureState) => {
          swipePosition.setValue({ x: gestureState.dx, y: gestureState.dy * 0.25 });
        },
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dx > swipeThreshold) {
            handleDecision("known");
            return;
          }

          if (gestureState.dx < -swipeThreshold) {
            handleDecision("unknown");
            return;
          }

          Animated.spring(swipePosition, {
            toValue: { x: 0, y: 0 },
            useNativeDriver: false,
            speed: 18,
            bounciness: 10
          }).start();
        }
      }),
    [handleDecision, mode, swipePosition, swipeThreshold]
  );

  const restartSession = useCallback(() => {
    swipePosition.setValue({ x: 0, y: 0 });
    setSession(createSession());
    setMode("word");
    setScreen("deck");
  }, [swipePosition]);

  const restoreSession = useCallback((state: PersistedSessionState) => {
    const deckById = new Map(vocabularyDeck.map((card) => [card.id, card]));
    const restoredDeck = state.deckIds.map((id) => deckById.get(id)).filter(Boolean) as VocabularyCard[];
    const fallbackDeck = restoredDeck.length ? restoredDeck : shuffleDeck(vocabularyDeck);

    swipePosition.setValue({ x: 0, y: 0 });
    setSession({
      deck: fallbackDeck,
      index: clamp(state.index, 0, fallbackDeck.length),
      knownCount: state.knownCount,
      unknownCount: state.unknownCount,
      decisions: state.decisions
    });
    setMode(state.mode);
    setSwipeThreshold(clamp(state.swipeThreshold ?? 120, 80, 200));
  }, [swipePosition]);

  useEffect(() => {
    if (restoreState !== "idle") return;

    setRestoreState("restoring");
    loadSessionState()
      .then((state) => {
        if (state) {
          restoreSession(state);
        }
      })
      .finally(() => setRestoreState("restored"));
  }, [restoreSession, restoreState]);

  useEffect(() => {
    const timer = setTimeout(() => setShowIntroTitle(false), 2000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (restoreState !== "restored") return;

    const stateToPersist: PersistedSessionState = {
      deckIds: deck.map((card) => card.id),
      index,
      knownCount,
      unknownCount,
      decisions,
      mode,
      swipeThreshold
    };

    saveSessionState(stateToPersist);
  }, [deck, decisions, index, knownCount, mode, restoreState, swipeThreshold, unknownCount]);

  const unknownCards = useMemo(
    () => deck.filter((card) => decisions[card.id] === "unknown"),
    [deck, decisions]
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.screen}>
        <View style={styles.backgroundOrbTop} />
        <View style={styles.backgroundOrbBottom} />

        <View style={styles.header}>
          <Text style={styles.eyebrow}>Swipe & learn</Text>
          {showIntroTitle ? (
            <Text style={[styles.title, { fontSize: responsiveTitleSize, lineHeight: responsiveTitleLineHeight }]}>
              Build your English with every card.
            </Text>
          ) : null}

          <View style={styles.topNavRow}>
            <TopNavButton label="Deck" active={screen === "deck"} onPress={() => setScreen("deck")} />
            <TopNavButton label="Stats" active={screen === "stats"} onPress={() => setScreen("stats")} />
            <TopNavButton label="Settings" active={screen === "settings"} onPress={() => setScreen("settings")} />
          </View>

          <View style={styles.statsRow}>
            <StatPill label="Remaining" value={mode === "complete" ? "0" : String(cardsRemaining)} />
            <StatPill label="Know" value={String(knownCount)} tone="known" />
            <StatPill label="Learn" value={String(unknownCount)} tone="unknown" />
          </View>
        </View>

        <View style={styles.deckArea}>
          {screen === "stats" ? (
            <StatsCard
              knownCount={knownCount}
              unknownCount={unknownCount}
              totalCount={deck.length}
              unknownCards={unknownCards}
              onRestart={restartSession}
            />
          ) : screen === "settings" ? (
            <SettingsCard
              swipeThreshold={swipeThreshold}
              onDecreaseThreshold={() =>
                setSwipeThreshold((value) => {
                  const current = getSensitivityIndex(value);
                  const nextIndex = clamp(current + 1, 0, SENSITIVITY_LEVELS.length - 1);
                  return SENSITIVITY_LEVELS[nextIndex].threshold;
                })
              }
              onIncreaseThreshold={() =>
                setSwipeThreshold((value) => {
                  const current = getSensitivityIndex(value);
                  const nextIndex = clamp(current - 1, 0, SENSITIVITY_LEVELS.length - 1);
                  return SENSITIVITY_LEVELS[nextIndex].threshold;
                })
              }
              onBackToDeck={() => setScreen("deck")}
            />
          ) : mode === "complete" ? (
            <CompletionCard
              knownCount={knownCount}
              unknownCount={unknownCount}
              totalCount={deck.length}
              onRestart={restartSession}
            />
          ) : mode === "context" && currentCard ? (
            <ContextCard card={currentCard} onContinue={advanceToNextWord} />
          ) : currentCard ? (
            <>
              {nextCard ? (
                <View style={[styles.card, styles.previewCard]}>
                  <Text style={styles.previewLabel}>Up next</Text>
                  <Text style={styles.previewWord}>{nextCard.sourceWord}</Text>
                  <Text style={styles.previewMeaning}>{nextCard.englishMeaning}</Text>
                </View>
              ) : null}

              <Animated.View style={[styles.card, styles.activeCard, animatedCardStyle]} {...panResponder.panHandlers}>
                <Animated.View style={[styles.swipeBadge, styles.knowBadge, { opacity: knowOpacity }]}>
                  <Text style={styles.swipeBadgeText}>KNOW</Text>
                </Animated.View>

                <Animated.View style={[styles.swipeBadge, styles.learnBadge, { opacity: learnOpacity }]}>
                  <Text style={styles.swipeBadgeText}>LEARN</Text>
                </Animated.View>

                <Text style={styles.cardLabel}>Portuguese word</Text>
                <Text style={styles.word}>{currentCard.sourceWord}</Text>
                <Text style={styles.meaning}>{currentCard.englishMeaning}</Text>
                <Text style={styles.cardHint}>
                  Swipe right if you know it. Swipe left to study it in context.
                </Text>

                <View style={styles.actionsRow}>
                  <Pressable onPress={() => handleDecision("unknown")} style={[styles.actionButton, styles.secondaryButton]}>
                    <Text style={styles.secondaryButtonText}>Need context</Text>
                  </Pressable>
                  <Pressable onPress={() => handleDecision("known")} style={[styles.actionButton, styles.primaryButton]}>
                    <Text style={styles.primaryButtonText}>I know this</Text>
                  </Pressable>
                </View>
              </Animated.View>
            </>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>10 words. Natural examples. Fast repetition.</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

type StatPillProps = {
  label: string;
  value: string;
  tone?: "default" | "known" | "unknown";
};

function StatPill({ label, value, tone = "default" }: StatPillProps) {
  return (
    <View
      style={[
        styles.statPill,
        tone === "known" ? styles.statPillKnown : null,
        tone === "unknown" ? styles.statPillUnknown : null
      ]}
    >
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function TopNavButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.topNavButton, active ? styles.topNavButtonActive : null]}>
      <Text style={[styles.topNavButtonText, active ? styles.topNavButtonTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

function ContextCard({ card, onContinue }: { card: VocabularyCard; onContinue: () => void }) {
  return (
    <View style={[styles.card, styles.contextCard]}>
      <Text style={styles.contextEyebrow}>Learn in context</Text>
      <Text style={styles.contextWord}>{card.sourceWord}</Text>
      <Text style={styles.contextMeaning}>{card.englishMeaning}</Text>

      <View style={styles.examplesBlock}>
        {card.exampleSentences.map((sentence, sentenceIndex) => (
          <View key={`${card.id}-${sentenceIndex}`} style={styles.exampleRow}>
            <Text style={styles.exampleIndex}>{sentenceIndex + 1}</Text>
            <Text style={styles.exampleText}>{sentence}</Text>
          </View>
        ))}
      </View>

      <Pressable onPress={onContinue} style={[styles.actionButton, styles.primaryButton, styles.fullWidthButton]}>
        <Text style={styles.primaryButtonText}>Continue</Text>
      </Pressable>
    </View>
  );
}

function CompletionCard({
  knownCount,
  unknownCount,
  totalCount,
  onRestart
}: {
  knownCount: number;
  unknownCount: number;
  totalCount: number;
  onRestart: () => void;
}) {
  return (
    <View style={[styles.card, styles.completionCard]}>
      <Text style={styles.contextEyebrow}>Session complete</Text>
      <Text style={styles.completionTitle}>Nice work.</Text>
      <Text style={styles.completionText}>
        You reviewed all {totalCount} words and built a quick picture of what you already know.
      </Text>

      <View style={styles.completionStats}>
        <View style={styles.completionStat}>
          <Text style={styles.completionStatValue}>{knownCount}</Text>
          <Text style={styles.completionStatLabel}>Known</Text>
        </View>
        <View style={styles.completionStat}>
          <Text style={styles.completionStatValue}>{unknownCount}</Text>
          <Text style={styles.completionStatLabel}>Studied</Text>
        </View>
      </View>

      <Pressable onPress={onRestart} style={[styles.actionButton, styles.primaryButton, styles.fullWidthButton]}>
        <Text style={styles.primaryButtonText}>Start again</Text>
      </Pressable>
    </View>
  );
}

function StatsCard({
  knownCount,
  unknownCount,
  totalCount,
  unknownCards,
  onRestart
}: {
  knownCount: number;
  unknownCount: number;
  totalCount: number;
  unknownCards: VocabularyCard[];
  onRestart: () => void;
}) {
  const reviewed = knownCount + unknownCount;
  const knownRate = reviewed ? Math.round((knownCount / reviewed) * 100) : 0;

  return (
    <View style={[styles.card, styles.contextCard]}>
      <Text style={styles.contextEyebrow}>Your stats</Text>
      <Text style={styles.completionTitle}>{knownRate}% known</Text>
      <Text style={styles.completionText}>
        Reviewed {reviewed} / {totalCount}. Keep going for quick repetition.
      </Text>

      <View style={styles.examplesBlock}>
        <Text style={styles.statsSectionTitle}>Words to review</Text>
        {unknownCards.length ? (
          unknownCards.slice(0, 5).map((card) => (
            <View key={card.id} style={styles.exampleRow}>
              <Text style={styles.exampleIndex}>•</Text>
              <Text style={styles.exampleText}>
                {card.sourceWord} — {card.englishMeaning}
              </Text>
            </View>
          ))
        ) : (
          <View style={styles.exampleRow}>
            <Text style={styles.exampleIndex}>✓</Text>
            <Text style={styles.exampleText}>Nothing flagged yet. Nice.</Text>
          </View>
        )}
      </View>

      <Pressable onPress={onRestart} style={[styles.actionButton, styles.primaryButton, styles.fullWidthButton]}>
        <Text style={styles.primaryButtonText}>Start fresh</Text>
      </Pressable>
    </View>
  );
}

function SettingsCard({
  swipeThreshold,
  onDecreaseThreshold,
  onIncreaseThreshold,
  onBackToDeck
}: {
  swipeThreshold: number;
  onDecreaseThreshold: () => void;
  onIncreaseThreshold: () => void;
  onBackToDeck: () => void;
}) {
  const [showInfo, setShowInfo] = useState(false);
  const sensitivityLabel = SENSITIVITY_LEVELS[getSensitivityIndex(swipeThreshold)].label;

  return (
    <View style={[styles.card, styles.contextCard]}>
      <Text style={styles.contextEyebrow}>Settings</Text>
      <Text style={styles.contextWord}>Swipe sensitivity</Text>
      <View style={styles.sensitivityRow}>
        <Text style={styles.contextMeaning}>Sensitivity: {sensitivityLabel}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="What does swipe sensitivity mean?"
          onPress={() => setShowInfo(true)}
          style={styles.infoIconButton}
        >
          <Text style={styles.infoIconText}>!</Text>
        </Pressable>
      </View>

      <View style={styles.settingsRow}>
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          pressRetentionOffset={12}
          onPress={onDecreaseThreshold}
          style={({ pressed }) => [
            styles.actionButton,
            styles.secondaryButton,
            pressed ? styles.pressedShadow : null,
            pressed ? styles.pressedSecondaryTransform : null
          ]}
        >
          <Text style={[styles.secondaryButtonText, styles.arrowButtonText]}>‹</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          pressRetentionOffset={12}
          onPress={onIncreaseThreshold}
          style={({ pressed }) => [
            styles.actionButton,
            styles.primaryButton,
            pressed ? styles.pressedShadow : null,
            pressed ? styles.pressedPrimaryTransform : null
          ]}
        >
          <Text style={[styles.primaryButtonText, styles.arrowButtonText]}>›</Text>
        </Pressable>
      </View>

      <Pressable onPress={onBackToDeck} style={[styles.actionButton, styles.primaryButton, styles.fullWidthButton]}>
        <Text style={styles.primaryButtonText}>Return to deck</Text>
      </Pressable>

      {showInfo ? (
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => setShowInfo(false)}
              style={styles.modalCloseButton}
            >
              <Text style={styles.modalCloseText}>✕</Text>
            </Pressable>
            <Text style={styles.modalTitle}>Swipe sensitivity</Text>
            <Text style={styles.modalBody}>
              This controls how far you need to drag the card before it counts as a decision.{"\n\n"}
              Higher sensitivity means shorter swipes will trigger. Lower sensitivity means you need to swipe farther.
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7efe2"
  },
  screen: {
    flex: 1,
    backgroundColor: "#f7efe2",
    paddingHorizontal: 20,
    paddingVertical: 16
  },
  backgroundOrbTop: {
    position: "absolute",
    top: -40,
    right: -20,
    width: 180,
    height: 180,
    borderRadius: 999,
    backgroundColor: "#ffd89f",
    opacity: 0.5
  },
  backgroundOrbBottom: {
    position: "absolute",
    bottom: 90,
    left: -40,
    width: 220,
    height: 220,
    borderRadius: 999,
    backgroundColor: "#b7d7d8",
    opacity: 0.45
  },
  header: {
    gap: 10
  },
  topNavRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 2
  },
  topNavButton: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(31,41,55,0.08)"
  },
  topNavButtonActive: {
    backgroundColor: "#1f2937",
    borderColor: "rgba(31,41,55,0.18)"
  },
  topNavButtonText: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.6,
    color: "#334155"
  },
  topNavButtonTextActive: {
    color: "#fdfcf7"
  },
  eyebrow: {
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 1.2,
    color: "#b15f33",
    textTransform: "uppercase"
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "800",
    color: "#1f2937",
    maxWidth: 320
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4
  },
  statPill: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "rgba(31,41,55,0.08)"
  },
  statPillKnown: {
    backgroundColor: "rgba(203,241,210,0.92)"
  },
  statPillUnknown: {
    backgroundColor: "rgba(255,223,204,0.96)"
  },
  statLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#5f6c7b",
    textTransform: "uppercase",
    letterSpacing: 0.8
  },
  statValue: {
    marginTop: 6,
    fontSize: 24,
    fontWeight: "800",
    color: "#1f2937"
  },
  deckArea: {
    flex: 1,
    justifyContent: "center",
    marginTop: 16,
    marginBottom: 12
  },
  card: {
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.95)",
    padding: 24,
    minHeight: 470,
    shadowColor: "#5f6c7b",
    shadowOpacity: 0.14,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 10
    },
    elevation: 4,
    borderWidth: 1,
    borderColor: "rgba(31,41,55,0.08)"
  },
  previewCard: {
    position: "absolute",
    top: 18,
    left: 12,
    right: 12,
    minHeight: 430,
    backgroundColor: "rgba(255,250,244,0.72)",
    transform: [{ scale: 0.97 }]
  },
  activeCard: {
    justifyContent: "space-between"
  },
  previewLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#8f7658"
  },
  previewWord: {
    marginTop: 20,
    fontSize: 38,
    fontWeight: "800",
    color: "#1f2937"
  },
  previewMeaning: {
    marginTop: 6,
    fontSize: 18,
    fontWeight: "600",
    color: "#6b7280"
  },
  swipeBadge: {
    position: "absolute",
    top: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 2
  },
  knowBadge: {
    right: 20,
    backgroundColor: "#e4f8e7",
    borderColor: "#1f9d55"
  },
  learnBadge: {
    left: 20,
    backgroundColor: "#fff1e5",
    borderColor: "#e36b2c"
  },
  swipeBadgeText: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1,
    color: "#1f2937"
  },
  cardLabel: {
    marginTop: 48,
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1.2,
    color: "#8f7658"
  },
  word: {
    marginTop: 18,
    fontSize: 50,
    lineHeight: 54,
    fontWeight: "800",
    color: "#1f2937"
  },
  meaning: {
    marginTop: 10,
    fontSize: 28,
    fontWeight: "700",
    color: "#b15f33"
  },
  cardHint: {
    marginTop: 18,
    fontSize: 17,
    lineHeight: 25,
    color: "#556070"
  },
  actionsRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 28
  },
  actionButton: {
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 58
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "#fff3ea"
  },
  primaryButton: {
    flex: 1,
    backgroundColor: "#1f2937"
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#c15d1a"
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#fdfcf7"
  },
  contextCard: {
    justifyContent: "space-between"
  },
  contextEyebrow: {
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1.1,
    color: "#b15f33"
  },
  contextWord: {
    marginTop: 18,
    fontSize: 42,
    fontWeight: "800",
    color: "#1f2937"
  },
  contextMeaning: {
    marginTop: 8,
    fontSize: 24,
    fontWeight: "700",
    color: "#52606d"
  },
  examplesBlock: {
    marginTop: 26,
    gap: 14
  },
  statsSectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: "#8f7658"
  },
  exampleRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    backgroundColor: "#f8f5ef",
    borderRadius: 18,
    padding: 16
  },
  exampleIndex: {
    width: 24,
    height: 24,
    borderRadius: 12,
    textAlign: "center",
    textAlignVertical: "center",
    overflow: "hidden",
    fontSize: 13,
    fontWeight: "800",
    color: "#1f2937",
    backgroundColor: "#ffd89f",
    paddingTop: 3
  },
  exampleText: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    color: "#334155"
  },
  fullWidthButton: {
    flex: 0,
    marginTop: 26
  },
  settingsRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 18
  },
  sensitivityRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  infoIconButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(31,41,55,0.18)"
  },
  infoIconText: {
    fontSize: 16,
    fontWeight: "900",
    color: "#1f2937",
    paddingTop: 1
  },
  modalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(15,23,42,0.35)",
    alignItems: "center",
    justifyContent: "center",
    padding: 18
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.98)",
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(31,41,55,0.12)"
  },
  modalCloseButton: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center"
  },
  modalCloseText: {
    fontSize: 16,
    fontWeight: "900",
    color: "#334155"
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#1f2937",
    paddingRight: 40
  },
  modalBody: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    color: "#475569"
  },
  arrowButtonText: {
    fontSize: 22,
    lineHeight: 22,
    paddingTop: 1
  },
  pressedShadow: {
    shadowColor: "#0f172a",
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10
  },
  pressedSecondaryTransform: {
    transform: [{ translateY: 1 }]
  },
  pressedPrimaryTransform: {
    transform: [{ translateY: 1 }]
  },
  completionCard: {
    justifyContent: "center"
  },
  completionTitle: {
    marginTop: 16,
    fontSize: 42,
    fontWeight: "800",
    color: "#1f2937"
  },
  completionText: {
    marginTop: 14,
    fontSize: 18,
    lineHeight: 28,
    color: "#52606d"
  },
  completionStats: {
    flexDirection: "row",
    gap: 14,
    marginTop: 28
  },
  completionStat: {
    flex: 1,
    backgroundColor: "#f8f5ef",
    borderRadius: 24,
    paddingVertical: 22,
    paddingHorizontal: 16,
    alignItems: "center"
  },
  completionStatValue: {
    fontSize: 34,
    fontWeight: "800",
    color: "#1f2937"
  },
  completionStatLabel: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: "700",
    color: "#8f7658",
    textTransform: "uppercase",
    letterSpacing: 1
  },
  footer: {
    alignItems: "center"
  },
  footerText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#6b7280"
  }
});
