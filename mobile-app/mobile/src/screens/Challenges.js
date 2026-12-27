import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { T, Card, Bar, Btn, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, shekel } from '../api';

const NAMES = { no_delivery: 'שבוע ללא הזמנת אוכל', save_extra: 'חיסכון של 100 ₪ נוספים', log_streak: 'רישום הוצאות 7 ימים ברציפות' };
const MEDALS = { bronze: ['🥉', 'חוסך מתחיל'], silver: ['🥈', 'חוסך מתקדם'], gold: ['🏆', 'אלוף החיסכון'] };

export default function Challenges({ onBack }) {
  const t = useTheme();
  const { tr, rowDir } = useLang();
  const [data, setData] = useState(null);
  const [fresh, setFresh] = useState([]);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const x = await api('GET', '/api/challenges');
      setData(x); setErr('');
      if (x.new.length) setFresh(x.new);
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  async function check(done) {
    try { await api('PUT', '/api/challenges/checkin', { done }); load(); } catch (e) { setErr(e.message); }
  }
  const count = (c) => (c.id === 'save_extra' ? shekel(c.progress) + ' / ' + shekel(c.goal) : tr('ימים: {a} / {b}', { a: c.progress, b: c.goal }));
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]}>
      <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, justifyContent: 'center' }}><T bold color={t.primary}>{tr('חזרה')}</T></Pressable>
      <T size={28} bold>{tr('אתגרי השבוע 🔥')}</T>
      <ErrorText>{err}</ErrorText>
      {fresh.map((id) => (
        <Card key={id} style={{ borderWidth: 3, borderColor: t.sun }}>
          <T bold accessibilityRole="alert">{tr('כל הכבוד! השלמת אתגר: {name}', { name: tr(NAMES[id]) })}</T>
        </Card>
      ))}
      {data && data.challenges.map((c) => (
        <Card key={c.id} style={{ gap: 8 }}>
          <T bold size={17}>{tr(NAMES[c.id])}</T>
          <Bar pct={(c.progress / c.goal) * 100} color={c.done ? t.sun : t.mint} />
          <T size={14} muted>{count(c)}{c.done ? ' ✓' : ''}</T>
          {c.id === 'no_delivery' && (
            <Btn kind={data.checked_today ? 'soft' : 'primary'} title={tr(data.checked_today ? 'ביטול הסימון של היום' : 'היום לא הזמנתי אוכל')} onPress={() => check(!data.checked_today)} />
          )}
        </Card>
      ))}
      {data && (
        <>
          <T size={20} bold>{tr('ההישגים שלי')}</T>
          <T muted>{tr('נקודות: {n}', { n: data.points })}</T>
          <View style={{ flexDirection: rowDir, gap: 8 }}>
            {data.medals.map((m) => (
              <Card key={m.id} style={{ flex: 1, alignItems: 'center', gap: 4, borderWidth: 2, borderColor: m.earned ? t.sun : t.line, opacity: m.earned ? 1 : 0.55 }}>
                <T size={34} style={{ textAlign: 'center' }}>{MEDALS[m.id][0]}</T>
                <T size={13} bold style={{ textAlign: 'center' }}>{tr(MEDALS[m.id][1])}</T>
                <T size={12} muted style={{ textAlign: 'center' }}>{m.earned ? tr('הושג ✓') : tr('מ-{n} נקודות', { n: m.at })}</T>
              </Card>
            ))}
          </View>
          <T size={13} muted>{tr('כל אתגר שמושלם בשבוע שווה 100 נקודות.')}</T>
        </>
      )}
    </ScrollView>
  );
}
