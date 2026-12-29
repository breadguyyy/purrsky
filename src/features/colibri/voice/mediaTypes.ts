export type VoiceMedia = {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>
  getDisplayMedia: (
    constraints: MediaStreamConstraints,
  ) => Promise<MediaStream>
}

export type VoiceMediaSupport = {
  screenShare: boolean
  screenShareReason?: string
}
