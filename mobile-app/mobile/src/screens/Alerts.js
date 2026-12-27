import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { T, Card, Btn, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, shekel } from '../api';

// Turns an alert from the server into a title and a sentence in the chosen language.
function describe(a, tr, cats) {
  if (a.type === 'budget_near') return ['שים לב להוצאות שלך!', tr(a.of === 'budget' ? 'ניצלת {p}% מהתקציב החודשי, ונותרו עוד {n} ימים עד סוף החודש.' : 'הוצאת {p}% מההכנסה החודשית, ונותרו עוד {n} ימים עד סוף החודש.', { p: a.percent, n: a.days_left })];
  if (a.type === 'budget_over') return ['חריגה מתקציב', tr(a.of === 'budget' ? 'עברת את התקציב החודשי ({p}%).' : 'ההוצאות עברו את ההכנסה החודשית ({p}%).', { p: a.percent })];
  if (a.type === 'recurring_soon') return ['תזכורת לתשלום קרוב', tr('תשלום: {name}, {sum}. ימים עד החיוב: {n}.', { name: a.name, sum: shekel(a.amount_cents), n: a.in_days })];
  if (a.type === 'category_up') return ['זוהתה עלייה בהוצאות', tr('ההוצאות על {cat} גבוהות ב-{p}% לעומת אותם ימים בחודש הקודם.', { cat: tr((cats.find((c) => c.id === a.category_id) || { name: 'אחר' }).name), p: a.percent })];
  if (a.type === 'savings_up') return ['הישג חדש! 🎉', tr('חסכת השבוע {sum} יותר מהשבוע שעבר. כל הכבוד!', { sum: shekel(a.more_cents) })];
  return ['התגעגענו אליך!', tr('עברו {n} ימים מאז שעדכנת את ההוצאות שלך.', { n: a.days })];
}

export default function Alerts({ cats, onBack, onSettings }) {
  const t = useTheme();
  const { tr } = useLang();
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('GET', '/api/alerts').then(setList).catch((e) => setErr(e.message)); }, []);
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]}>
      <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, justifyContent: 'center' }}><T bold color={t.primary}>{tr('חזרה')}</T></Pressable>
      <T size={28} bold>{tr('מרכז ההתראות')}</T>
      <ErrorText>{err}</ErrorText>
      {list && list.length === 0 && <T muted>{tr('אין התראות כרגע.')}</T>}
      {(list || []).map((a, i) => {
        const [title, body] = describe(a, tr, cats);
        const warn = a.type === 'budget_near' || a.type === 'budget_over';
        const good = a.type === 'savings_up';
        return (
          <Card key={i} style={{ gap: 4, borderWidth: 2, backgroundColor: warn ? t.dangerBg : t.card, borderColor: warn ? t.coral : good ? t.sun : t.line }}>
            <T bold color={warn ? t.danger : t.ink}>{tr(title)}</T>
            <T>{body}</T>
          </Card>
        );
      })}
      <Btn kind="soft" title={tr('אילו התראות לקבל')} onPress={onSettings} />
    </ScrollView>
  );
}
