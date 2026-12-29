declare module 'react-native/Libraries/Blob/File' {
  const File: new (
    parts: Array<Blob | string>,
    name: string,
    options?: {type?: string; lastModified?: number},
  ) => File
  export default File
}
