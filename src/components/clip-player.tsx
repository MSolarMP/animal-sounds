import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';

import { Button } from '@/components/button';

type Props = { url: string; label: string; variant?: 'filled' | 'plain' };

export function ClipPlayer({ url, label, variant }: Props) {
  const player = useAudioPlayer(url);
  const { playing } = useAudioPlayerStatus(player);

  async function toggle() {
    if (playing) return player.pause();
    await player.seekTo(0);
    player.play();
  }

  return <Button label={playing ? 'Stop' : label} onPress={toggle} variant={variant} />;
}
