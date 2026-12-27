import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, Modal, View } from 'react-native';
import { T, Btn, useTheme } from './ui';
import { useLang } from './lang';

const COINS = 20;
const CONFETTI = 40;
const COLORS = ['#173F35', '#91C9AE', '#E8B45F', '#D96156', '#F6F3EA'];
const GREEN = '#1FD17A';
const EMOJIS = ['🥳', '🎊', '🎉'];
const PARTY = 12;

function Falling({ x, delay, duration, height, spin, children }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.linear, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, duration, delay]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [-60, height + 60] });
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', spin + 'deg'] });
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: x, top: 0, transform: [{ translateY }, { rotate }] }}>
      {children}
    </Animated.View>
  );
}

// Slow soft pulse (under one per second, so it never flashes).
function usePulse(on) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return undefined;
    const step = (toValue) => Animated.timing(v, { toValue, duration: 600, useNativeDriver: true });
    const a = Animated.loop(Animated.sequence([step(1), step(0)]));
    a.start();
    return () => a.stop();
  }, [v, on]);
  return v;
}

function Light({ color, pulse, flip, style }) {
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: flip ? [0.55, 0.15] : [0.15, 0.55] });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: color, opacity }, style]} />;
}

// A sagging rope with little flags, hung across the top of the screen.
function Garland({ width, top }) {
  const n = 9;
  const points = Array.from({ length: n + 1 }, (_, i) => ({ x: (width * i) / n, y: top + 36 * 4 * (i / n) * (1 - i / n) }));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, direction: 'ltr' }}>
      {points.slice(1).map((b, i) => {
        const a = points[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        return <View key={'r' + i} style={{ position: 'absolute', left: (a.x + b.x - len) / 2, top: (a.y + b.y) / 2, width: len + 1, height: 3, backgroundColor: '#FFFFFF', transform: [{ rotate: Math.atan2(b.y - a.y, b.x - a.x) + 'rad' }] }} />;
      })}
      {points.slice(1, n).map((p, i) => (
        <View key={'f' + i} style={{ position: 'absolute', left: p.x - 12, top: p.y + 2, width: 0, height: 0, borderLeftWidth: 12, borderRightWidth: 12, borderTopWidth: 26, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: COLORS[i % COLORS.length] }} />
      ))}
    </View>
  );
}

// "Goal reached": a green light is always shown. Party lights, confetti and coins move only
// when animation is on and the OS does not ask to reduce motion.
export default function Celebration({ goalName, animate, onClose }) {
  const t = useTheme();
  const { tr } = useLang();
  const [reduce, setReduce] = useState(true);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => setReduce(true)); }, []);
  const moving = animate && !reduce;
  const pulse = usePulse(moving);
  const { width, height } = Dimensions.get('window');
  const pieces = useMemo(() => Array.from({ length: COINS + CONFETTI + PARTY }, (_, i) => ({
    coin: i < COINS,
    emoji: i >= COINS + CONFETTI ? EMOJIS[i % EMOJIS.length] : null,
    color: COLORS[i % COLORS.length],
    x: Math.random() * (width - 40),
    delay: Math.random() * 1500,
    duration: 2200 + Math.random() * 1800,
    size: 28 + Math.random() * 16,
    spin: Math.round(Math.random() * 1440 - 720),
  })), [width]);
  const glow = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] });
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} visible>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'hidden' }}>
        {moving && (
          <>
            <Light color="#5B3FD1" pulse={pulse} style={{ top: -60, left: -60 }} />
            <Light color="#FF6B5B" pulse={pulse} flip style={{ top: -60, right: -60 }} />
            <Light color="#FFC83D" pulse={pulse} flip style={{ bottom: -60, left: -60 }} />
            <Light color="#4DA8FF" pulse={pulse} style={{ bottom: -60, right: -60 }} />
          </>
        )}
        {moving && pieces.map((p, i) => (
          <Falling key={i} x={p.x} delay={p.delay} duration={p.duration} height={height} spin={p.coin || p.emoji ? 0 : p.spin}>
            {p.emoji ? (
              <T size={p.size}>{p.emoji}</T>
            ) : p.coin ? (
              <View style={{ width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: '#FFC83D', borderWidth: 2, borderColor: '#E0A100', alignItems: 'center', justifyContent: 'center' }}>
                <T bold size={p.size * 0.55} color="#7A5400" style={{ textAlign: 'center' }}>₪</T>
              </View>
            ) : (
              <View style={{ width: 9, height: 16, borderRadius: 2, backgroundColor: p.color }} />
            )}
          </Falling>
        ))}
        <Garland width={width} top={40} />
        <View style={{ width: '100%', maxWidth: 360 }}>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -12, bottom: -12, left: -12, right: -12, borderRadius: 34, backgroundColor: GREEN, opacity: moving ? glow : 0.6 }} />
          <View accessible accessibilityRole="alert" style={{ backgroundColor: t.card, borderRadius: 24, borderWidth: 4, borderColor: GREEN, padding: 24, gap: 10 }}>
            <View style={{ alignSelf: 'center', width: 56, height: 56, borderRadius: 28, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' }}>
              <T bold size={32} color="#062B19" style={{ textAlign: 'center' }}>✓</T>
            </View>
            <T size={40} style={{ textAlign: 'center' }} accessibilityElementsHidden importantForAccessibility="no">{EMOJIS.join(' ')}</T>
            <T size={30} bold color={t.good} style={{ textAlign: 'center' }}>{tr('הגעת ליעד!')}</T>
            <T style={{ textAlign: 'center' }}>{tr('כל הכבוד, החיסכון ל"{name}" הצליח.', { name: goalName })}</T>
            <Btn kind="mint" title={tr('סגירה')} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
