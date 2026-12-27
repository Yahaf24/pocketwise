import React, { createContext, useContext } from 'react';
import { useLang } from './lang';
import { I18nManager, Pressable, Text as RNText, TextInput, View, StyleSheet } from 'react-native';

// Dark green: main actions and success. Light green: data and progress. Cream: background.
// Gold: rewards. Red: overspending and warnings.
export const light = { bg: '#F6F3EA', card: '#FFFFFF', ink: '#173F35', muted: '#52645D', primary: '#173F35', onPrimary: '#F6F3EA', tint: '#DCEFE4', mint: '#91C9AE', sun: '#E8B45F', coral: '#D96156', line: '#E4DFD0', good: '#173F35', danger: '#AD3B32', dangerBg: '#FBE6E3' };
export const dark = { bg: '#0F221D', card: '#19342C', ink: '#F6F3EA', muted: '#B9CAC2', primary: '#91C9AE', onPrimary: '#0F221D', tint: '#234A3D', mint: '#91C9AE', sun: '#E8B45F', coral: '#D96156', line: '#2F4F44', good: '#91C9AE', danger: '#FF9D94', dangerBg: '#4A2522' };

export const ThemeContext = createContext(light);
export const useTheme = () => useContext(ThemeContext);

export function T({ style, size = 16, bold, muted, color, children, ...p }) {
  const t = useTheme();
  const { align, writingDirection } = useLang();
  return (
    <RNText {...p} style={[{ color: color || (muted ? t.muted : t.ink), fontSize: size, fontWeight: bold ? '700' : '400', textAlign: align, writingDirection }, style]}>
      {children}
    </RNText>
  );
}
export function Card({ style, children }) {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.card, borderRadius: 16, padding: 14 }, style]}>{children}</View>;
}
export function Btn({ title, onPress, kind = 'primary', disabled, style }) {
  const t = useTheme();
  const bg = kind === 'soft' ? t.tint : t.primary;
  const fg = kind === 'soft' ? t.ink : t.onPrimary;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={[{ minHeight: 52, borderRadius: 16, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, opacity: disabled ? 0.5 : 1 }, style]}>
      <T bold size={17} color={fg} style={{ textAlign: 'center' }}>{title}</T>
    </Pressable>
  );
}
export function Field({ label, style, ...p }) {
  const t = useTheme();
  const { align, writingDirection } = useLang();
  return (
    <View style={{ gap: 6 }}>
      {label ? <T bold size={15}>{label}</T> : null}
      <TextInput accessibilityLabel={label} placeholderTextColor={t.muted} {...p}
        style={[{ minHeight: 48, borderWidth: 2, borderColor: t.line, borderRadius: 14, paddingHorizontal: 14, fontSize: 16, color: t.ink, backgroundColor: t.card, textAlign: align, writingDirection }, style]} />
    </View>
  );
}
export function Bar({ pct, color, over }) {
  const t = useTheme();
  const { rowDir } = useLang();
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: t.line, overflow: 'hidden', flexDirection: rowDir }}>
      <View style={{ width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: over ? t.coral : color || t.mint, borderRadius: 5 }} />
    </View>
  );
}
export function ErrorText({ children }) {
  const t = useTheme();
  const { tr } = useLang();
  return children ? <T color={t.danger} size={14} accessibilityRole="alert">{tr(children)}</T> : null;
}
export const s = StyleSheet.create({ screen: { flex: 1 }, pad: { paddingHorizontal: 20, gap: 12, paddingBottom: 24 } });
