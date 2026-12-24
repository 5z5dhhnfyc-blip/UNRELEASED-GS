"""Adjusts the generated Xcode project: background audio, dark appearance and the app icon."""
import plistlib
import re
import shutil

APP = 'ios/App/App/'

with open(APP + 'Info.plist', 'rb') as f:
    info = plistlib.load(f)
info['UIBackgroundModes'] = ['audio']
info['UIUserInterfaceStyle'] = 'Dark'
with open(APP + 'Info.plist', 'wb') as f:
    plistlib.dump(info, f)

# Without the playback category, iOS stops web audio when the phone locks or is on silent.
with open(APP + 'AppDelegate.swift') as f:
    swift = f.read()
swift, count = re.subn(
    r'(didFinishLaunchingWithOptions[^{]*\{)',
    r'\1\n        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)',
    swift, count=1)
if count != 1:
    raise SystemExit('AppDelegate.swift has changed shape; could not enable background audio')
with open(APP + 'AppDelegate.swift', 'w') as f:
    f.write('import AVFoundation\n' + swift)

shutil.copy('icon.png', APP + 'Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
