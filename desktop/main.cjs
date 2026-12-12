const { app, BrowserWindow, session } = require('electron')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

const scanner = pathToFileURL(join(__dirname, 'app', 'QRclip.html')).href

function createWindow() {
  const window = new BrowserWindow({
    title: 'QRclip',
    width: 660,
    height: 860,
    minWidth: 350,
    minHeight: 540,
    icon: join(__dirname, 'app', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      navigateOnDragDrop: false,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.once('ready-to-show', () => window.show())
  window.loadURL(scanner)
}

function allowed(contents, permission, details) {
  if (contents?.getURL() !== scanner || details.isMainFrame === false) return false
  if (permission === 'clipboard-sanitized-write') return true
  if (permission !== 'media') return false
  if (details.mediaTypes) return details.mediaTypes.length === 1 && details.mediaTypes[0] === 'video'
  return details.mediaType === 'video'
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
    allowed(contents, permission, details))
  session.defaultSession.setPermissionRequestHandler((contents, permission, respond, details) =>
    respond(allowed(contents, permission, details)))
  createWindow()
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
