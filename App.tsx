import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, Linking, Modal, Pressable, ScrollView, StatusBar, StyleSheet,
  Text, View, useColorScheme, useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocales } from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CONTACT_EMAIL, fetchStationInfo, fetchStreamQuality, INSTAGRAM_URL, PRIVACY_URL,
  Song, STREAM_URL,
} from './src/radio';

const LOGO = require('./radio-logo.png');
const HISTORY_KEY = 'indiepop.history.v1';
const PREFS_KEY = 'indiepop.preferences.v1';
type ThemeChoice = 'system' | 'light' | 'dark';
type Palette = { bg: string; card: string; ink: string; muted: string; line: string; mint: string; mintInk: string; accent: string };
const LIGHT: Palette = { bg: '#EAF1EE', card: '#FFFFFF', ink: '#14243D', muted: '#667184', line: '#DCE4E1', mint: '#DDF4EB', mintInk: '#00856A', accent: '#16253F' };
const DARK: Palette = { bg: '#121827', card: '#202A3B', ink: '#F5F7FB', muted: '#B2BDCC', line: '#354155', mint: '#183B38', mintInk: '#62D6B2', accent: '#8F9FFF' };

function keyOf(song?: Song) { return song ? song.title.trim().toLocaleLowerCase() : ''; }
function mergeHistory(api: Song[], local: Song[], current?: Song) {
  const result: Song[] = [];
  const seen = new Set<string>();
  for (const song of [...api, ...local]) {
    if (!song.title || keyOf(song) === keyOf(current)) continue;
    const key = `${keyOf(song)}|${song.artist.trim().toLocaleLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key); result.push(song);
    if (result.length === 5) break;
  }
  return result;
}

function Artwork({ uri, size, palette }: { uri?: string; size: number; palette: Palette }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  return <View style={[styles.artFrame, { width: size, height: size, backgroundColor: palette.mint }]}>
    <Image source={uri && !failed ? { uri } : LOGO} style={{ width: '100%', height: '100%' }} resizeMode="cover" onError={() => setFailed(true)} />
  </View>;
}

function RadioApp() {
  const systemTheme = useColorScheme();
  const locales = useLocales();
  const { width, height } = useWindowDimensions();
  const player = useAudioPlayer(STREAM_URL, { updateInterval: 1000 });
  const playerStatus = useAudioPlayerStatus(player);
  const [language, setLanguage] = useState<'es' | 'en'>(() => locales[0]?.languageCode?.toLowerCase() === 'en' ? 'en' : 'es');
  const [manualLanguageSelected, setManualLanguageSelected] = useState(false);
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>('system');
  const [volume, setVolume] = useState(0.9);
  const [current, setCurrent] = useState<Song | undefined>(undefined);
  const [history, setHistory] = useState<Song[]>([]);
  const [quality, setQuality] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const currentRef = useRef<Song | undefined>(undefined);
  const previousRef = useRef<Song[]>([]);
  const isEnglish = language === 'en';
  const dark = themeChoice === 'system' ? systemTheme === 'dark' : themeChoice === 'dark';
  const palette = dark ? DARK : LIGHT;
  const compact = height < 740 || width < 360;
  const t = useCallback((es: string, en: string) => isEnglish ? en : es, [isEnglish]);

  useEffect(() => { currentRef.current = current; }, [current]);
  useEffect(() => { previousRef.current = history; }, [history]);

  useEffect(() => {
    if (!manualLanguageSelected) setLanguage(locales[0]?.languageCode?.toLowerCase() === 'en' ? 'en' : 'es');
  }, [locales, manualLanguageSelected]);

  useEffect(() => {
    let alive = true;
    AsyncStorage.multiGet([PREFS_KEY, HISTORY_KEY]).then(([prefsItem, historyItem]) => {
      if (!alive) return;
      try {
        const prefs = prefsItem[1] ? JSON.parse(prefsItem[1]) : {};
        if (['system', 'light', 'dark'].includes(prefs.theme)) setThemeChoice(prefs.theme);
        if (typeof prefs.volume === 'number') setVolume(Math.max(0, Math.min(1, prefs.volume)));
      } catch { /* use device defaults */ }
      try { setHistory(historyItem[1] ? JSON.parse(historyItem[1]) : []); } catch { setHistory([]); }
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ theme: themeChoice, volume })).catch(() => undefined);
    player.volume = volume;
  }, [themeChoice, volume, player]);

  const refresh = useCallback(async () => {
    try {
      const info = await fetchStationInfo();
      if (info.current) {
        const old = currentRef.current;
        if (old && keyOf(old) !== keyOf(info.current)) {
          const updated = mergeHistory([], [old, ...previousRef.current], info.current);
          setHistory(updated);
          previousRef.current = updated;
          AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated)).catch(() => undefined);
        }
        currentRef.current = info.current;
        setCurrent(info.current);
        const combined = mergeHistory(info.previous, previousRef.current, info.current);
        previousRef.current = combined;
        setHistory(combined);
        AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(combined)).catch(() => undefined);
        if (playerStatus.playing) {
          player.updateLockScreenMetadata({
            title: info.current.title,
            artist: info.current.artist || 'Indie Pop',
            albumTitle: 'Indie Pop',
            artworkUrl: info.current.art,
          });
        }
        setError(false);
      } else if (!currentRef.current) setError(true);
    } catch { if (!currentRef.current) setError(true); }
    finally { setLoading(false); }
  }, [player, playerStatus.playing]);

  useEffect(() => {
    let active = true;
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => undefined);
    refresh();
    fetchStreamQuality().then((value) => { if (active) setQuality(value); });
    const timer = setInterval(() => { if (active) refresh(); }, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [refresh]);

  const togglePlayback = async () => {
    if (playerStatus.playing) {
      player.pause(); player.setActiveForLockScreen(false); return;
    }
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
    player.setActiveForLockScreen(true, {
      title: current?.title ?? 'Indie Pop', artist: current?.artist || 'Radio online',
      albumTitle: 'Indie Pop', artworkUrl: current?.art,
    });
    player.play();
  };

  const toggleTheme = () => setThemeChoice((value) => value === 'system' ? 'dark' : value === 'dark' ? 'light' : 'system');
  const themeLabel = themeChoice === 'system' ? '◐' : themeChoice === 'dark' ? '☾' : '☼';
  const rows = useMemo(() => history.slice(0, 5), [history]);
  const currentArtworkSize = Math.min(102, Math.max(72, Math.round(width * (compact ? 0.22 : 0.27))));
  const rowHeight = compact ? 40 : 46;

  return <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top', 'bottom']}>
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={palette.bg} />
    <View style={[styles.screen, { paddingHorizontal: compact ? 14 : 20 }]}>
      <View style={styles.header}>
        <View style={styles.identity}>
          <Image source={LOGO} style={{ width: compact ? 40 : 48, height: compact ? 40 : 48, borderRadius: 13 }} resizeMode="cover" />
          <View style={{ flex: 1 }}>
            <Text style={[styles.brand, { color: palette.ink, fontSize: compact ? 17 : 21 }]}>Indie Pop</Text>
            <Text style={[styles.location, { color: palette.muted }]}>{t('MONTEVIDEO, URUGUAY', 'MONTEVIDEO, URUGUAY')}</Text>
          </View>
        </View>
        <View style={styles.topControls}>
          <Pressable accessibilityLabel={t('Cambiar tema', 'Change theme')} onPress={toggleTheme} style={[styles.themeButton, { backgroundColor: palette.card }]}><Text style={{ color: palette.ink, fontSize: 17 }}>{themeLabel}</Text></Pressable>
          {(['es', 'en'] as const).map((value) => <Pressable key={value} onPress={() => { setManualLanguageSelected(true); setLanguage(value); }} style={[styles.langButton, { backgroundColor: language === value ? palette.accent : palette.card }]}><Text style={{ color: language === value ? (dark ? '#111827' : '#FFFFFF') : palette.ink, fontWeight: '700', fontSize: 11 }}>{value.toUpperCase()}</Text></Pressable>)}
        </View>
      </View>
      <Text style={[styles.tagline, { color: palette.muted, fontSize: compact ? 10 : 12 }]}>{t('Pop independiente en español, sonando todo el día desde Uruguay.', 'Independent Spanish-language pop, playing all day from Uruguay.')}</Text>

      <View style={styles.currentArea}>
        <View style={[styles.nowCard, { backgroundColor: palette.card, borderColor: palette.line, padding: compact ? 9 : 12 }]}>
          <Artwork uri={current?.art} size={currentArtworkSize} palette={palette} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.eyebrow, { color: palette.mintInk }]}>{t('AHORA SONANDO', 'NOW PLAYING')}</Text>
            <Text numberOfLines={2} style={[styles.songTitle, { color: palette.ink, fontSize: compact ? 15 : 19 }]}>{current?.title ?? (loading ? t('Conectando con la radio…', 'Connecting to the radio…') : t('Radio en vivo', 'Live radio'))}</Text>
            <Text numberOfLines={1} style={[styles.artist, { color: palette.muted, fontSize: compact ? 11 : 13 }]}>{current?.artist || 'Indie Pop'}</Text>
            {!!current?.genre && <Text numberOfLines={1} style={[styles.genre, { color: palette.mintInk }]}>{current.genre}</Text>}
          </View>
        </View>
        <View style={styles.liveRow}>
          <View style={[styles.livePill, { backgroundColor: palette.mint }]}><View style={styles.liveDot} /><Text style={[styles.liveText, { color: palette.mintInk }]}>{playerStatus.playing ? t('ESCUCHANDO EN VIVO', 'LISTENING LIVE') : t('EN VIVO · TOCA PARA ESCUCHAR', 'ON AIR · TAP TO LISTEN')}</Text></View>
          {quality ? <Text numberOfLines={1} style={[styles.quality, { color: palette.muted }]}>{quality}</Text> : null}
        </View>
        {error && <Text style={styles.errorText}>{t('No se pudo actualizar la radio. Revisa tu conexión.', 'Could not refresh the radio. Check your connection.')}</Text>}
      </View>

      <Pressable onPress={togglePlayback} style={[styles.playButton, { backgroundColor: palette.accent, minHeight: compact ? 48 : 56 }]}>
        <Text style={[styles.playIcon, { color: dark ? '#101827' : '#FFFFFF' }]}>{playerStatus.playing ? 'Ⅱ' : '▶'}</Text>
        <Text style={[styles.playLabel, { color: dark ? '#101827' : '#FFFFFF', fontSize: compact ? 13 : 15 }]}>{playerStatus.playing ? t('PAUSAR RADIO', 'PAUSE RADIO') : t('ESCUCHAR EN VIVO', 'LISTEN LIVE')}</Text>
      </Pressable>

      <View style={styles.volumeRow}>
        <Text style={[styles.volumeLabel, { color: palette.muted }]}>{t('VOLUMEN', 'VOLUME')}</Text>
        <Slider style={styles.volumeSlider} minimumValue={0} maximumValue={1} step={0.01} value={volume} onValueChange={setVolume} minimumTrackTintColor="#008F73" maximumTrackTintColor={palette.line} thumbTintColor={palette.accent} />
      </View>

      <View style={[styles.historyCard, { backgroundColor: palette.card, borderColor: palette.line }]}>
        <Text style={[styles.eyebrow, { color: palette.mintInk, paddingHorizontal: 11, paddingTop: 9, paddingBottom: 4 }]}>{t('SONÓ RECIÉN', 'RECENTLY PLAYED')}</Text>
        {rows.length ? rows.map((song, index) => <View key={`${song.title}-${song.artist}-${index}`} style={[styles.historyRow, { height: rowHeight }]}>
          <Artwork uri={song.art} size={compact ? 32 : 37} palette={palette} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.historyTitle, { color: palette.ink }]}>{song.title}</Text>
            <Text numberOfLines={1} style={[styles.historyArtist, { color: palette.muted }]}>{song.artist}</Text>
          </View>
          {!!song.genre && <Text numberOfLines={1} style={[styles.historyGenre, { color: palette.mintInk }]}>{song.genre}</Text>}
        </View>) : <View style={[styles.emptyHistory, { height: rowHeight * 2 }]}>{loading ? <ActivityIndicator color={palette.mintInk} /> : <Text style={[styles.historyArtist, { color: palette.muted }]}>{t('El historial aparecerá cuando la API lo comparta.', 'Recent songs will appear when the station API provides them.')}</Text>}</View>}
      </View>

      <View style={styles.footer}>
        <View style={styles.socialRow}>
          <Pressable onPress={() => Linking.openURL(`mailto:${CONTACT_EMAIL}`)}><Text style={[styles.socialLink, { color: palette.ink }]}>✉  {CONTACT_EMAIL}</Text></Pressable>
          <Pressable onPress={() => Linking.openURL(INSTAGRAM_URL)}><Text style={[styles.socialLink, { color: palette.ink }]}>◎  @indiepopradio</Text></Pressable>
        </View>
        <Text style={[styles.copyright, { color: palette.muted }]}>© 2026 Indie Pop · {t('Todos los derechos reservados', 'All rights reserved')}</Text>
        <Pressable onPress={() => setPrivacyOpen(true)} style={[styles.privacyButton, { backgroundColor: palette.card, borderColor: palette.line }]}><Text style={[styles.privacyText, { color: palette.muted }]}>{t('Política de privacidad', 'Privacy policy')}</Text></Pressable>
      </View>
    </View>
    <Modal visible={privacyOpen} animationType="slide" onRequestClose={() => setPrivacyOpen(false)}>
      <SafeAreaView style={[styles.privacyModal, { backgroundColor: palette.bg }]}>
        <Text style={[styles.privacyModalTitle, { color: palette.ink }]}>{t('Política de privacidad', 'Privacy policy')}</Text>
        <ScrollView style={styles.policyScroll}>
          <Text style={[styles.privacyCopy, { color: palette.muted }]}>{t(
            'Última actualización: 6 de diciembre de 2026.\n\nResponsable y contacto\nIndie Pop, Uruguay. Consultas sobre privacidad: contacto@indiepopradio.com.uy.\n\nDatos y funciones\nLa app no requiere una cuenta ni pide ubicación precisa, cámara, micrófono, contactos o archivos personales. Para emitir la radio, se conecta a https://indiepopradio.com.uy/stream. Consulta https://radio.indiepopradio.com.uy/api/live-info/ para mostrar la canción actual, el historial, el estilo y las carátulas disponibles. Estos servicios reciben datos técnicos de conexión como dirección IP, fecha y hora, y datos necesarios para responder.\n\nLa lista Sonó recién se guarda en el almacenamiento privado del dispositivo y conserva hasta cinco canciones anteriores con sus datos y carátulas disponibles. La canción actual se excluye del historial. El tema y el volumen se guardan localmente; el idioma elegido manualmente prevalece durante la sesión. El historial y las preferencias locales no se envían a Indie Pop como estadísticas de escucha. Se eliminan al borrar los datos o desinstalar la app.\n\nServicios de terceros\nEl stream, la API y las carátulas se sirven mediante proveedores de alojamiento y red, que pueden procesar datos técnicos de conexión para operar y proteger estos servicios. Si escribís al correo de contacto, el proveedor de correo procesa el mensaje y la dirección para entregarlo. Los proveedores pueden tratar datos en otros países conforme a sus propias condiciones y políticas.\n\nConservación y seguridad\nEl historial, el tema y el volumen permanecen en el almacenamiento privado de la app hasta que se borren sus datos o se desinstale. Los proveedores conservan sus registros según sus políticas. Las conexiones usan HTTPS cuando el servicio lo admite. Ningún sistema puede garantizar seguridad absoluta.\n\nMenores y cambios\nLa app no está diseñada para recopilar deliberadamente datos personales de menores. Esta política se actualizará si cambian la app o el tratamiento de datos.',
            'Last updated: December 6, 2026.\n\nController and contact\nIndie Pop, Uruguay. Privacy questions: contacto@indiepopradio.com.uy.\n\nApp data and features\nThe app does not require an account or request precise location, camera, microphone, contacts, or personal files. To play the station, it connects to https://indiepopradio.com.uy/stream. It queries https://radio.indiepopradio.com.uy/api/live-info/ to display the current song, history, genre, and available artwork. These services receive technical connection data such as IP address, date and time, and information needed to respond.\n\nRecently played songs are stored in the app’s private device storage and retain up to five previous songs with available metadata and artwork. The current song is excluded. Theme and volume are stored locally; the manually selected language stays active for the current session. Local history and preferences are not sent to Indie Pop as listening analytics. It is removed when app data is cleared or the app is uninstalled.\n\nThird-party services\nThe stream, API, and artwork are delivered through hosting and network providers, which may process technical connection data to operate and protect these services. If you email the contact address, your mail provider processes the message and address to deliver it. Providers may process data in other countries under their own terms and policies.\n\nRetention and security\nHistory, theme, and volume remain in the app’s private storage until its data is cleared or it is uninstalled. Providers retain their logs under their own policies. Connections use HTTPS where the service supports it. No system can guarantee absolute security.\n\nChildren and changes\nThe app is not designed to knowingly collect children’s personal data. This policy will be updated if the app or data practices change.'
          )}</Text>
        </ScrollView>
        <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} style={styles.policyLink}><Text style={{ color: palette.mintInk }}>{t('Abrir política completa en la web', 'Open full privacy policy on the web')}</Text></Pressable>
        <Pressable onPress={() => setPrivacyOpen(false)} style={[styles.closeButton, { backgroundColor: palette.accent }]}><Text style={{ color: dark ? '#101827' : 'white', fontWeight: '700' }}>{t('Cerrar', 'Close')}</Text></Pressable>
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

export default function App() { return <SafeAreaProvider><RadioApp /></SafeAreaProvider>; }

const styles = StyleSheet.create({
  safe: { flex: 1 }, screen: { flex: 1, paddingTop: 4, paddingBottom: 3 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, gap: 8 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 }, brand: { fontWeight: '800', letterSpacing: -0.4 }, location: { fontSize: 8, fontWeight: '700', letterSpacing: 1.3, marginTop: 2 },
  topControls: { flexDirection: 'row', alignItems: 'center', gap: 5 }, themeButton: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, langButton: { height: 35, minWidth: 33, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  tagline: { textAlign: 'center', marginTop: 6, marginBottom: 7 }, currentArea: { flexGrow: 1, flexShrink: 1, justifyContent: 'center', minHeight: 130 },
  nowCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 19, borderWidth: 1, gap: 11 }, artFrame: { borderRadius: 13, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 8, fontWeight: '800', letterSpacing: 1.1 }, songTitle: { fontWeight: '800', marginTop: 3 }, artist: { marginTop: 2 }, genre: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  liveRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 7 }, livePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20 }, liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#03A77E' }, liveText: { fontSize: 7, fontWeight: '800', letterSpacing: 0.5 }, quality: { fontSize: 9, fontWeight: '700' }, errorText: { fontSize: 9, color: '#C14343', textAlign: 'center', marginTop: 5 },
  playButton: { borderRadius: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', position: 'relative', elevation: 3 }, playIcon: { position: 'absolute', left: 18, fontSize: 20, fontWeight: '900' }, playLabel: { fontWeight: '900', letterSpacing: 0.7 },
  volumeRow: { flexDirection: 'row', alignItems: 'center', height: 45, gap: 8 }, volumeLabel: { fontWeight: '700', fontSize: 10, width: 54 }, volumeSlider: { flex: 1, height: 36 },
  historyCard: { flexGrow: 0, flexShrink: 1, borderRadius: 17, borderWidth: 1, paddingHorizontal: 8, paddingBottom: 4, minHeight: 100 }, historyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 3 }, historyTitle: { fontSize: 9, fontWeight: '800' }, historyArtist: { fontSize: 8, marginTop: 1 }, historyGenre: { fontSize: 7, fontWeight: '600', maxWidth: 72 }, emptyHistory: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  footer: { marginTop: 'auto', paddingTop: 6 }, socialRow: { minHeight: 23, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 }, socialLink: { fontSize: 8, fontWeight: '600' }, copyright: { fontSize: 7, textAlign: 'center', marginVertical: 2 }, privacyButton: { minHeight: 34, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 3 }, privacyText: { fontSize: 9 },
  privacyModal: { flex: 1, padding: 24, gap: 18 }, privacyModalTitle: { fontSize: 23, fontWeight: '800' }, privacyCopy: { lineHeight: 22 }, policyScroll: { flex: 1 }, policyLink: { paddingVertical: 10 }, closeButton: { marginTop: 'auto', borderRadius: 22, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
