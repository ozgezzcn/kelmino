import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { HostView } from '@/components/BottomSheet';
import { wordDataFor } from '@/data/wordData';
import type { OpenResult } from '@/features/game/gameService';
import { gameService, useLibrary } from '@/features/game/service';
import { DailyHero } from '@/features/home/DailyHero';
import { HomeHeader, PracticeCard, ResumeCard } from '@/features/home/HomeParts';
import { dailyHero, dailyNumber, resumeCard } from '@/features/home/homeState';
import { PracticeChoiceSheet } from '@/features/home/PracticeChoiceSheet';
import { PracticeSheet } from '@/features/home/PracticeSheet';
import { WordsCard } from '@/features/home/WordsCard';
import { getDailyPuzzle } from '@/game/daily';
import { useT } from '@/i18n';
import { difficultyFor, playableGameLanguage, useSettings } from '@/store/settingsStore';
import { RADIUS, SPACE, TYPE } from '@/theme/tokens';
import { useReduceMotion } from '@/theme/useReduceMotion';
import { useTheme } from '@/theme/useTheme';
import { wordsService } from '@/features/words/service';

/** Play tab: today's daily first, then practice and any game to resume. */
export default function HomeScreen() {
  const theme = useTheme();
  const m = useT();
  const p = theme.palette;
  const insets = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const length = useSettings((s) => s.practiceLength);
  const setLength = useSettings((s) => s.setPracticeLength);
  const setDifficulty = useSettings((s) => s.setDifficulty);
  const [sheet, setSheet] = useState<'none' | 'length' | 'choice'>('none');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const practiceRef = useRef<HostView>(null);
  const storage = useLibrary((l) => l.storage);
  const onboardingDone = useSettings((s) => s.onboardingDone);
  const language = useSettings((s) => playableGameLanguage(s.gameLanguage));
  const difficulty = useSettings((s) => difficultyFor(s, playableGameLanguage(s.gameLanguage)));
  const setGameLanguage = useSettings((s) => s.setGameLanguage);

  // First launch only: the introduction opens above Play, once. Existing players were marked
  // done when storage opened; without storage it is not forced on every start. Choosing a game
  // language inside the introduction switches the library (storage → pending → ok again), which
  // must not open it a second time.
  const introOpened = useRef(false);
  useEffect(() => {
    if (storage === 'ok' && !onboardingDone && !introOpened.current) {
      introOpened.current = true;
      router.push('/onboarding');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storage]);

  const todayUtc = useLibrary((l) => l.todayUtc);
  const todayDaily = useLibrary((l) => l.todayDaily);
  const dailyBlocked = useLibrary((l) => l.dailyBlocked);
  const practice = useLibrary((l) => l.practice);
  const expiredDaily = useLibrary((l) => l.expiredDaily);
  const notice = useLibrary((l) => l.notice);
  const progress = useLibrary((l) => l.progress);
  const puzzle = getDailyPuzzle(new Date(`${todayUtc}T12:00:00Z`), wordDataFor(language).schedule);
  const hero = dailyHero({ todayDaily, dailyBlocked });
  const resume = resumeCard(practice, m);
  const expired = resumeCard(expiredDaily, m);

  /** One action at a time: a double tap on any CTA opens one game. */
  const go = useCallback(async (open: () => Promise<OpenResult>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await open();
      if (result === 'opened') {
        setSheet('none');
        router.push('/play');
      } else if (result === 'needs-choice') setSheet('choice');
    } catch {
      // The service has already set its notice; nothing opens.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const startPractice = (n: number, replace = false) => void go(() => gameService.startPractice(n, { replace }));
  const retry = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      // Storage back: the saved-words collection is read again too (it stayed "unavailable").
      if (await gameService.retryStorage()) await wordsService.load();
    } catch {
      // Still unavailable: the service's notice says so.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: p.bg }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + SPACE[2] }]} showsVerticalScrollIndicator={false}>
        <HomeHeader
          theme={theme}
          streak={progress ? progress.streak.current : null}
          reduced={reduced}
          onStreakPress={() => router.navigate('/stats')}
          language={language}
          onLanguage={(l) => {
            setSheet('none');
            setGameLanguage(l);
          }}
          busy={busy}
        />

        {notice && (
          <View style={[styles.notice, { backgroundColor: p.streakSoft }]} accessibilityLiveRegion="polite">
            <Text style={[styles.noticeText, { color: p.text }]}>{m.notices[notice]}</Text>
          </View>
        )}

        <DailyHero
          theme={theme}
          hero={hero}
          puzzleNumber={puzzle?.number ?? null}
          week={progress?.week ?? null}
          hasPlayed={(progress?.dailiesPlayed ?? 0) > 0}
          reduced={reduced}
          busy={busy}
          onOpen={() => void go(gameService.openDaily)}
          onRetry={() => void retry()}
        />

        {resume && (
          <ResumeCard
            theme={theme}
            title={m.home.continuePractice}
            meta={resume.summary}
            data={resume}
            disabled={busy}
            onPress={() => void go(gameService.resumePractice)}
          />
        )}

        <PracticeCard ref={practiceRef} theme={theme} disabled={busy} onPress={() => setSheet('length')} />

        <WordsCard theme={theme} />

        {expired && (
          <ResumeCard
            theme={theme}
            compact
            title={m.home.finishDaily(dailyNumber(expiredDaily) ?? 0)}
            meta={m.home.expiredSummary(expired.used, expired.maxAttempts)}
            data={expired}
            disabled={busy}
            onPress={() => void go(gameService.openExpiredDaily)}
          />
        )}
      </ScrollView>

      <PracticeSheet
        visible={sheet === 'length'}
        theme={theme}
        selected={length}
        difficulty={difficulty}
        reduced={reduced}
        busy={busy}
        returnFocusRef={practiceRef}
        onSelect={setLength}
        onDifficulty={(d) => setDifficulty(language, d)}
        onStart={(n) => startPractice(n)}
        onClose={() => setSheet('none')}
      />
      <PracticeChoiceSheet
        visible={sheet === 'choice'}
        game={resume}
        theme={theme}
        returnFocusRef={practiceRef}
        onClose={() => setSheet('none')}
        onContinue={() => void go(gameService.resumePractice)}
        onStartNew={() => startPractice(length, true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: SPACE[4], paddingBottom: SPACE[6], gap: SPACE[4], maxWidth: 560, width: '100%', alignSelf: 'center' },
  notice: { borderRadius: RADIUS.md, padding: SPACE[3] },
  noticeText: { ...TYPE.callout },
});
