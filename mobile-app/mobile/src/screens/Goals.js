import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { T, Card, Bar, Btn, Field, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, shekel, toCents, reachedGoal, parseMonth, monthLabel, monthlyNeeded } from '../api';
import Celebration from '../Celebration';
import { getCelebrate } from '../prefs';

export default function Goals({ onChallenges }) {
  const t = useTheme();
  const { tr, rowDir } = useLang();
  const [list, setList] = useState([]);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [when, setWhen] = useState('');
  const [dateFor, setDateFor] = useState(null);
  const [newDate, setNewDate] = useState('');
  const [addTo, setAddTo] = useState(null);
  const [amt, setAmt] = useState('');
  const [err, setErr] = useState('');
  const [party, setParty] = useState(null);
  const [animate, setAnimate] = useState(true);
  useEffect(() => { getCelebrate().then(setAnimate); }, []);
  const load = useCallback(async () => { try { setList(await api('GET', '/api/goals')); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  async function create() {
    const cents = toCents(target);
    if (!name.trim() || !cents) return setErr('נא למלא שם וסכום יעד');
    const date = when.trim() ? parseMonth(when) : null;
    if (when.trim() && !date) return setErr('נא להזין תאריך עתידי בצורה חודש/שנה, למשל 6/2027');
    try { await api('POST', '/api/goals', { name: name.trim(), target_cents: cents, target_date: date }); setName(''); setTarget(''); setWhen(''); setErr(''); load(); } catch (e) { setErr(e.message); }
  }
  async function deposit(g) {
    const cents = toCents(amt);
    if (!cents) return setErr('נא להזין סכום חיובי');
    try {
      await api('PUT', '/api/goals/' + g.id, { name: g.name, target_cents: g.target_cents, saved_cents: g.saved_cents + cents, target_date: g.target_date });
      setAddTo(null); setAmt(''); setErr(''); load();
      if (reachedGoal(g.saved_cents, g.saved_cents + cents, g.target_cents)) { setAnimate(await getCelebrate()); setParty(g.name); }
    } catch (e) { setErr(e.message); }
  }
  async function saveDate(g) {
    const date = newDate.trim() ? parseMonth(newDate) : null;
    if (newDate.trim() && !date) return setErr('נא להזין תאריך עתידי בצורה חודש/שנה, למשל 6/2027');
    try {
      await api('PUT', '/api/goals/' + g.id, { name: g.name, target_cents: g.target_cents, saved_cents: g.saved_cents, target_date: date });
      setDateFor(null); setErr(''); load();
    } catch (e) { setErr(e.message); }
  }
  function remove(g) {
    Alert.alert(tr('למחוק את היעד "{name}"?', { name: g.name }), '', [
      { text: tr('ביטול'), style: 'cancel' },
      { text: tr('מחיקה'), style: 'destructive', onPress: async () => { try { await api('DELETE', '/api/goals/' + g.id); load(); } catch (e) { setErr(e.message); } } },
    ]);
  }
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]} keyboardShouldPersistTaps="handled">
      {party && <Celebration goalName={party} animate={animate} onClose={() => setParty(null)} />}
      <T size={28} bold>{tr('יעדי חיסכון')}</T>
      <Btn kind="soft" title={tr('אתגרים והישגים 🏆')} onPress={onChallenges} />
      <ErrorText>{err}</ErrorText>
      {list.length === 0 && <T muted>{tr('עוד אין יעדים. אפשר להוסיף את הראשון למטה.')}</T>}
      {list.map((g) => {
        const pct = Math.round((g.saved_cents / g.target_cents) * 100);
        const need = monthlyNeeded(g);
        return (
          <Card key={g.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: rowDir, justifyContent: 'space-between' }}><T bold size={18}>{g.name}</T><T bold color={pct >= 100 ? t.good : undefined}>{pct >= 100 ? tr('הושג ✓') : pct + '%'}</T></View>
            <Bar pct={pct} color={pct >= 100 ? t.primary : t.mint} />
            <T size={14} muted>{tr('{a} מתוך {b}', { a: shekel(g.saved_cents), b: shekel(g.target_cents) })}</T>
            {need && !need.overdue && (
              <View style={{ backgroundColor: t.tint, borderRadius: 12, padding: 10 }}>
                <T bold>{tr('לחסוך בכל חודש: {sum}', { sum: shekel(need.cents) })}</T>
                <T size={13} muted>{tr('עד {date}, חודשים שנותרו: {n}', { date: monthLabel(g.target_date), n: need.months })}</T>
              </View>
            )}
            {need && need.overdue && <T size={14} color={t.danger}>{tr('תאריך היעד עבר, ונותרו לחסוך {sum}', { sum: shekel(need.cents) })}</T>}
            {dateFor === g.id && (
              <View style={{ gap: 8 }}><Field label={tr('עד מתי? (חודש/שנה)')} value={newDate} onChangeText={setNewDate} keyboardType="numbers-and-punctuation" placeholder="6/2027" maxLength={7} /><Btn title={tr('שמירה')} onPress={() => saveDate(g)} /></View>
            )}
            {addTo === g.id ? (
              <View style={{ gap: 8 }}><Field label={tr('כמה להוסיף? (₪)')} value={amt} onChangeText={setAmt} keyboardType="decimal-pad" /><Btn title={tr('הוספה לחיסכון')} onPress={() => deposit(g)} /></View>
            ) : (
              <View style={{ flexDirection: rowDir, gap: 16 }}>
                <Pressable accessibilityRole="button" onPress={() => setAddTo(g.id)} style={{ minHeight: 44, justifyContent: 'center' }}><T bold color={t.primary}>{tr('הוספת סכום')}</T></Pressable>
                {pct < 100 && <Pressable accessibilityRole="button" onPress={() => { setDateFor(g.id); setNewDate(g.target_date ? monthLabel(g.target_date) : ''); }} style={{ minHeight: 44, justifyContent: 'center' }}><T bold color={t.primary}>{tr(g.target_date ? 'שינוי תאריך' : 'קביעת תאריך')}</T></Pressable>}
                <Pressable accessibilityRole="button" onPress={() => remove(g)} style={{ minHeight: 44, justifyContent: 'center' }}><T color={t.danger}>{tr('מחיקה')}</T></Pressable>
              </View>
            )}
          </Card>
        );
      })}
      <T size={18} bold>{tr('יעד חדש')}</T>
      <Field label={tr('שם היעד')} value={name} onChangeText={setName} maxLength={60} />
      <Field label={tr('סכום יעד (₪)')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
      <Field label={tr('עד מתי? (חודש/שנה, אפשר לדלג)')} value={when} onChangeText={setWhen} keyboardType="numbers-and-punctuation" placeholder="6/2027" maxLength={7} />
      <Btn title={tr('יצירת יעד')} onPress={create} />
    </ScrollView>
  );
}
