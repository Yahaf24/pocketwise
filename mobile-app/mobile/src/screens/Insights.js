import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { T, Card, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { api, shekel, thisMonth } from '../api';

export default function Insights({ cats, version }) {
  const t = useTheme();
  const { tr, rowDir, days } = useLang();
  const [ins, setIns] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setIns(await api('GET', '/api/insights?month=' + thisMonth())); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); }, [load, version]);
  const name = (id) => tr((cats.find((c) => c.id === id) || { name: 'ללא קטגוריה' }).name);
  const colors = [t.primary, t.mint, '#4F8A73', '#B7DCC9', '#6F8F84', '#A9B8AE'];
  const max = ins ? Math.max(1, ...ins.by_weekday.map((d) => d.total_cents)) : 1;
  const byDay = (i) => (ins ? (ins.by_weekday.find((d) => d.weekday === i) || { total_cents: 0 }).total_cents : 0);
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]}>
      <T size={28} bold>{tr('תובנות')}</T>
      <ErrorText>{err}</ErrorText>
      {ins && ins.by_category.length === 0 && <T muted>{tr('עוד אין הוצאות החודש, אז אין מה להציג.')}</T>}
      {ins && ins.by_category.length > 0 && (
        <Card style={{ gap: 10 }}>
          <T bold>{tr('הוצאות לפי קטגוריה')}</T>
          {ins.by_category.map((c, i) => (
            <View key={String(c.category_id)} style={{ gap: 4 }}>
              <View style={{ flexDirection: rowDir, justifyContent: 'space-between' }}><T>{name(c.category_id)}</T><T bold>{shekel(c.total_cents)}</T></View>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: t.line, flexDirection: rowDir }}>
                <View style={{ width: `${Math.round((c.total_cents / ins.expense_cents) * 100)}%`, backgroundColor: colors[i % colors.length], borderRadius: 5 }} />
              </View>
            </View>
          ))}
        </Card>
      )}
      {ins && (
        <Card style={{ gap: 10 }}>
          <T bold>{tr('הוצאות לפי יום בשבוע')}</T>
          <View style={{ flexDirection: rowDir, alignItems: 'flex-end', gap: 6, height: 140 }}>
            {days.map((d, i) => (
              <View key={d} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6, height: 140 }}>
                <View style={{ width: '70%', maxWidth: 28, height: Math.max(4, (byDay(i) / max) * 100), borderRadius: 8, backgroundColor: byDay(i) === max && max > 1 ? t.primary : t.mint }} />
                <T size={12} muted style={{ textAlign: 'center' }}>{d}</T>
              </View>
            ))}
          </View>
        </Card>
      )}
      {ins && ins.tips.map((tip, i) => (
        <Card key={i} style={{ backgroundColor: t.tint }}>
          <T><T bold>{tr('טיפ:')} </T>{tip.type === 'over_budget' ? tr('חרגת ב-{cat} ב-{sum}. כדאי להעביר סכום מקטגוריה אחרת.', { cat: name(tip.category_id), sum: shekel(tip.over_cents) }) : tr('ההוצאות עולות על ההכנסות ב-{sum} החודש.', { sum: shekel(tip.over_cents) })}</T>
        </Card>
      ))}
    </ScrollView>
  );
}
