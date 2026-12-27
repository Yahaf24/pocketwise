import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { T, Card, Field, ErrorText, useTheme, s } from '../ui';
import { useLang } from '../lang';
import { shekel, toCents, afford } from '../api';
import { loadSummary } from '../summary';

const VERDICTS = {
  yes: 'הרכישה מתאימה לתקציב הזמין שלך.',
  careful: 'אפשר, אבל זה יותר מחצי ממה שזמין לך. כדאי לחשוב על זה.',
  no: 'הרכישה חורגת מהתקציב הזמין שלך.',
};

export default function Afford({ onBack }) {
  const t = useTheme();
  const { tr } = useLang();
  const [d, setD] = useState(null);
  const [price, setPrice] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { loadSummary().then((x) => setD(x.d)).catch((e) => setErr(e.message)); }, []);
  const cents = toCents(price);
  const r = d && d.available !== null && cents ? afford(cents, d) : null;
  const bad = r && r.verdict === 'no';
  return (
    <ScrollView contentContainerStyle={[s.pad, { paddingTop: 48 }]} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, justifyContent: 'center' }}><T bold color={t.primary}>{tr('חזרה')}</T></Pressable>
      <T size={28} bold>{tr('האם אני יכול להרשות לעצמי?')}</T>
      <ErrorText>{err}</ErrorText>
      {d && d.available === null && <T muted>{tr('הוסיפי הכנסה או תקציב כדי לראות כמה זמין לך')}</T>}
      {d && d.available !== null && <T muted>{tr('התקציב הזמין שלך כרגע: {sum}', { sum: shekel(Math.max(0, d.available)) })}</T>}
      <Field label={tr('מחיר המוצר (₪)')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" />
      {r && (
        <>
          <Card style={{ backgroundColor: t.tint, gap: 4 }}>
            <T>{tr('יתרה לאחר הרכישה')}</T>
            <T size={34} bold color={bad ? t.danger : t.ink}>{shekel(Math.max(0, r.after))}</T>
            {bad ? <T bold color={t.danger}>{tr('חריגה של {sum}', { sum: shekel(-r.after) })}</T> : null}
          </Card>
          {r.percent !== null && (
            <Card><T>{tr('אחוז מהתקציב הזמין')}</T><T size={26} bold>{r.percent + '%'}</T></Card>
          )}
          <Card><T>{tr('התקציב היומי אחרי הרכישה')}</T><T size={22} bold>{shekel(r.dailyAfter)}</T></Card>
          <Card style={{ backgroundColor: bad ? t.dangerBg : r.verdict === 'careful' ? t.card : t.tint, borderWidth: 2, borderColor: bad ? t.coral : r.verdict === 'careful' ? t.sun : t.mint }}>
            <T bold color={bad ? t.danger : t.ink} accessibilityRole="alert">{tr(VERDICTS[r.verdict])}</T>
          </Card>
          <T size={13} muted>{tr('החישוב להמחשה בלבד ומניח שכל ההוצאות וההתחייבויות כבר נרשמו.')}</T>
        </>
      )}
    </ScrollView>
  );
}
