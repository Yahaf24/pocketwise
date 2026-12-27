import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { T, Card, Bar, Btn, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, shekel, thisMonth } from '../api';
import { loadSummary } from '../summary';

export function TxRow({ tx, cats }) {
  const t = useTheme();
  const { tr, rowDir } = useLang();
  const cat = cats.find((c) => c.id === tx.category_id);
  const inc = tx.type === 'income';
  return (
    <Card style={{ flexDirection: rowDir, alignItems: 'center', gap: 12, minHeight: 60 }}>
      <View style={{ flex: 1 }}>
        <T bold>{tx.note || (inc ? tr('הכנסה') : cat ? tr(cat.name) : tr('הוצאה'))}</T>
        <T size={13} muted>{(cat ? tr(cat.name) + ' · ' : '') + tx.occurred_on}</T>
      </View>
      <T bold color={inc ? t.good : t.danger}>{(inc ? '+' : '-') + shekel(tx.amount_cents)}</T>
    </Card>
  );
}

const greeting = (h) => (h >= 5 && h < 12 ? 'בוקר טוב! 👋' : h >= 12 && h < 17 ? 'צהריים טובים! 👋' : h >= 17 && h < 22 ? 'ערב טוב! 👋' : 'לילה טוב! 👋');

export default function Home({ cats, onSettings, onAdd, onAfford, onAlerts, version }) {
  const t = useTheme();
  const { tr, rowDir } = useLang();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [alerts, setAlerts] = useState(0);
  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try {
      const [sum, txs] = await Promise.all([loadSummary(), api('GET', '/api/transactions?month=' + thisMonth())]);
      setData({ ...sum, txs: txs.slice(0, 8) });
      api('GET', '/api/alerts').then((a) => setAlerts(a.length)).catch(() => setAlerts(0));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load, version]);
  const ins = data && data.ins;
  const goal = data && data.st.monthly_savings_cents;
  const d = data && data.d;
  const savedPct = goal ? Math.round((ins.saved_cents / goal) * 100) : 0;
  const tile = (label, value, color) => (
    <Card style={{ flex: 1, paddingHorizontal: 10 }}><T size={13} muted>{tr(label)}</T><T size={17} bold color={color}>{value}</T></Card>
  );
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />}>
      <View style={{ flexDirection: rowDir, justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T size={26} bold>{tr(greeting(new Date().getHours()))}</T>
          <T muted>{tr('בואו נגשים את המטרות הכלכליות שלך')}</T>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('מרכז ההתראות') + ' (' + alerts + ')'} onPress={onAlerts} style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: alerts ? t.dangerBg : t.card, alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 }}>
          <T size={20}>🔔</T>
          {alerts > 0 && <T size={12} bold color={t.danger} style={{ position: 'absolute', top: 0, right: 4 }}>{alerts}</T>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('הגדרות')} onPress={onSettings} style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
          <T size={20}>⚙</T>
        </Pressable>
      </View>
      <ErrorText>{err}</ErrorText>
      {ins && ins.over_budget.length > 0 && (
        <Card style={{ backgroundColor: t.dangerBg }}><T bold color={t.danger}>{tr('התראה')}</T><T>{tr('חרגת מהתקציב ב-{n} קטגוריות. פרטים במסך התקציב.', { n: ins.over_budget.length })}</T></Card>
      )}
      {d && (
        <Card style={{ backgroundColor: t.primary, gap: 6 }}>
          <T color={t.onPrimary}>{tr('הסכום הזמין להוצאות החודש')}</T>
          {d.available === null
            ? <T color={t.onPrimary} bold size={18}>{tr('הוסיפי הכנסה או תקציב כדי לראות כמה זמין לך')}</T>
            : <T size={38} bold color={t.onPrimary}>{shekel(Math.max(0, d.available))}</T>}
          {d.available < 0 ? <T color={t.onPrimary} bold>{tr('חריגה של {sum}', { sum: shekel(-d.available) })}</T> : null}
          {data.pending > 0 ? <T color={t.onPrimary} size={13}>{tr('אחרי {sum} הוצאות קבועות שעוד צפויות החודש', { sum: shekel(data.pending) })}</T> : null}
        </Card>
      )}
      {ins && (
        <View style={{ flexDirection: rowDir, gap: 8 }}>
          {tile('הכנסות', shekel(ins.income_cents), t.good)}
          {tile('הוצאות', shekel(ins.expense_cents), t.danger)}
          {tile('יעד חיסכון', goal ? shekel(goal) : '—')}
        </View>
      )}
      {d && d.available !== null && (
        <Card style={{ backgroundColor: t.tint, gap: 4 }}>
          <T>{tr('התקציב היומי הזמין שלך')}</T>
          <T size={32} bold>{shekel(d.daily)}</T>
          <T size={13} muted>{tr('ימים שנותרו עד סוף החודש, כולל היום: {n}', { n: d.daysLeft })}</T>
        </Card>
      )}
      {ins && (goal ? (
        <Card style={{ gap: 8 }}>
          <T bold>{tr('התקדמות לעבר יעד החיסכון החודשי')}</T>
          <T size={24} bold color={t.good}>{savedPct + '%'}</T>
          <Bar pct={savedPct} />
          <T size={14} muted>{tr('חסכת {a} מתוך {b}', { a: shekel(ins.saved_cents), b: shekel(goal) })}</T>
        </Card>
      ) : (
        <Btn kind="soft" title={tr('קביעת יעד חיסכון חודשי')} onPress={onSettings} />
      ))}
      <Btn kind="soft" title={tr('האם אני יכול להרשות לעצמי?')} onPress={onAfford} />
      <View style={{ flexDirection: rowDir, gap: 12 }}>
        <Btn kind="soft" title={tr('הוספת הכנסה')} onPress={() => onAdd('income')} style={{ flex: 1 }} />
        <Btn title={tr('הוספת הוצאה')} onPress={() => onAdd('expense')} style={{ flex: 1 }} />
      </View>
      <T size={18} bold>{tr('תנועות אחרונות')}</T>
      {data && data.txs.length === 0 && <T muted>{tr('עוד אין תנועות. לחצי על + כדי להתחיל.')}</T>}
      {data && data.txs.map((x) => <TxRow key={x.id} tx={x} cats={cats} />)}
    </ScrollView>
  );
}
