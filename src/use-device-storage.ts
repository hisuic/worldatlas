import { useEffect, useState, useSyncExternalStore } from 'react'
import { readDeviceFolder, rememberDeviceFolder, type AppBackup } from './country-notes'
import {
  canChooseDeviceFolder,
  chooseDeviceFolder,
  deviceErrorMessage,
  DeviceStorage,
  folderPermission,
  isFileError,
  type DeviceFolder,
} from './device-storage'

type Destination =
  | { kind: 'loading' }
  | { kind: 'browser' }
  | { kind: 'device'; store: DeviceStorage }
  | { kind: 'reconnect'; folder: DeviceFolder }

const noSubscription = () => () => {}
const noSnapshot = () => undefined

export function useDeviceStorage() {
  const [destination, setDestination] = useState<Destination>({ kind: 'loading' })
  const [connecting, setConnecting] = useState(false)
  const [message, setMessage] = useState<string>()
  const device = destination.kind === 'device' ? destination.store : undefined
  const folder = destination.kind === 'reconnect' ? destination.folder : device?.folder
  const snapshot = useSyncExternalStore(device?.subscribe ?? noSubscription, device?.getSnapshot ?? noSnapshot)
  const ready = destination.kind === 'browser' || destination.kind === 'device'
  const busy = connecting || destination.kind === 'loading' || Boolean(snapshot?.busy)

  useEffect(() => {
    let active = true

    async function restore() {
      const remembered = canChooseDeviceFolder ? await readDeviceFolder().catch(() => undefined) : undefined
      if (!active) return
      if (!remembered) {
        setDestination({ kind: 'browser' })
        return
      }

      const folder = remembered as DeviceFolder
      try {
        const granted = await folder.queryPermission(folderPermission) === 'granted'
        if (granted) {
          const store = await DeviceStorage.open(folder)
          if (active) setDestination({ kind: 'device', store })
          return
        }
      } catch (error) {
        if (active) setMessage(deviceErrorMessage(error, 'Could not open the device folder.'))
      }
      if (active) setDestination({ kind: 'reconnect', folder })
    }

    void restore()
    return () => { active = false }
  }, [])

  async function connect(action: () => Promise<void>, fallback: string) {
    setConnecting(true)
    setMessage(undefined)
    try {
      await action()
    } catch (error) {
      setMessage(deviceErrorMessage(error, fallback))
    } finally {
      setConnecting(false)
    }
  }

  function choose(initialize: () => Promise<AppBackup>) {
    return connect(async () => {
      const folder = await chooseDeviceFolder().catch((error: unknown) => {
        if (!isFileError(error, 'AbortError')) throw error
      })
      if (!folder) return

      const store = await DeviceStorage.open(folder, initialize)
      await rememberDeviceFolder(folder)
      setDestination({ kind: 'device', store })
    }, 'Could not use the selected folder. Try choosing it again.')
  }

  function reopen() {
    if (!folder) return

    return connect(async () => {
      if (await folder.requestPermission(folderPermission) !== 'granted') {
        setMessage('Allow access to the device folder to continue.')
        return
      }
      setDestination({ kind: 'device', store: await DeviceStorage.open(folder) })
    }, 'Could not open the device folder.')
  }

  function useBrowser() {
    return connect(async () => {
      await rememberDeviceFolder()
      setDestination({ kind: 'browser' })
    }, 'Could not switch to browser storage. Try again.')
  }

  return { kind: destination.kind, ready, busy, device, folder, snapshot, message, choose, reopen, useBrowser }
}
