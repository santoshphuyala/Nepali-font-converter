# TEMPORARY run-time check: installs the APK on an emulator and uses it like a person would.
import re, subprocess, sys, time
import xml.etree.ElementTree as ET

PKG = 'io.github.santoshphuyala.nepalifontconverter'
done = []

def adb(*args, check=True):
    r = subprocess.run(['adb', *args], capture_output=True, timeout=180)
    if check and r.returncode:
        raise RuntimeError(f'adb {args} failed: {(r.stderr or r.stdout).decode()[-400:]}')
    return r.stdout

def nodes():
    adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml', check=False)
    try:
        return [n.attrib for n in ET.fromstring(adb('exec-out', 'cat', '/sdcard/ui.xml', check=False)).iter('node')]
    except ET.ParseError:
        return []

def label(n):
    return n.get('text') or n.get('content-desc') or ''

def swipe(up=True):
    a, b = ('1700', '900') if up else ('900', '1700')
    adb('shell', 'input', 'swipe', '30', a, '30', b, '300')
    time.sleep(1.5)

def find(pred, what, timeout=60, scroll=False):
    end, tries = time.time() + timeout, 0
    while time.time() < end:
        for n in nodes():
            if pred(n) and n.get('bounds') != '[0,0][0,0]':
                return n
        tries += 1
        if scroll and tries % 2 == 0:
            swipe(up=(tries // 2) % 8 < 4)
        time.sleep(1.5)
    raise RuntimeError(f'not found: {what}; on screen: {[label(n) for n in nodes() if label(n)][:50]}')

def has(text, **kw):
    return find(lambda n: text in label(n), text, **kw)

def tap(n):
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', n['bounds']))
    adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
    time.sleep(2)

def back():
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
    time.sleep(2)

def resumed():
    out = adb('shell', 'dumpsys', 'activity', 'activities').decode(errors='replace')
    return [line.strip() for line in out.splitlines() if 'ResumedActivity' in line]

def foreground():
    return any(PKG in line for line in resumed())

def shot(name):
    open('/tmp/s.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
    subprocess.run(['convert', '/tmp/s.png', '-resize', '360x', '-quality', '45', f'/tmp/{name}.jpg'], check=True)

def picker(n):
    return n.get('package', '').endswith('documentsui')

def main(apk):
    adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
    time.sleep(20)
    adb('install', '-r', apk)
    adb('logcat', '-c')
    adb('shell', 'am', 'start', '-W', '-n', f'{PKG}/.MainActivity')
    has('Nepali Font Converter', timeout=150)
    time.sleep(4)
    shot('start')
    done.append('starts')

    tap(find(lambda n: n.get('class') == 'android.widget.EditText', 'input box'))
    adb('shell', "input text 'g]kfn'")
    time.sleep(2)
    if b'mInputShown=true' in adb('shell', 'dumpsys', 'input_method'):
        back()
    has('नेपाल', scroll=True)
    shot('converted')
    done.append('converts typed text')

    tap(has('Save as a text file', scroll=True))
    tap(find(lambda n: picker(n) and label(n).upper() == 'SAVE', 'Save button in the Android file picker'))
    has('Saved nepali-text-uni.txt', scroll=True)
    saved = adb('shell', 'cat', '/sdcard/Download/nepali-text-uni.txt').decode('utf-8-sig')
    assert saved == 'नेपाल', repr(saved)
    done.append('Save as writes the file to Downloads')

    tap(has('Open file', scroll=True))
    find(picker, 'Android file picker')
    tap(find(lambda n: picker(n) and label(n) == 'nepali-text-uni.txt', 'saved file in the picker'))
    has('Loaded nepali-text-uni.txt', scroll=True)
    done.append('Open file reads it back')

    tap(has('Typing guide', scroll=True))
    find(lambda n: label(n) == 'Close', 'Close button of the guide')
    back()
    assert foreground() and not any(label(n) == 'Close' for n in nodes()), 'Back did not close the guide'
    started = time.time()
    back()
    while foreground() and time.time() - started < 20:
        time.sleep(1)
    assert not foreground(), f'Back on the main screen did not leave the app: {resumed()} {[label(n) for n in nodes() if label(n)][:25]}'
    done.append(f'left after {time.time() - started:.0f}s')
    done.append('Back closes the guide, then leaves the app')

    crashes = adb('logcat', '-d', '-s', 'AndroidRuntime:E').decode(errors='replace')
    assert 'FATAL EXCEPTION' not in crashes, crashes[-1500:]
    done.append('no crashes')

try:
    main(sys.argv[1])
    print('::notice title=android-result::PASS: ' + '; '.join(done))
except Exception as e:
    try:
        shot('converted')
        log = adb('logcat', '-d', '-s', 'AndroidRuntime:E', 'Capacitor:*', 'Capacitor/Console:*').decode(errors='replace')[-1500:]
    except Exception:
        log = ''
    text = f'FAIL after [{"; ".join(done)}]: {e}\n{log}'
    print('::error title=android-result::' + text.replace('%', '%25').replace('\n', '%0A'))
    sys.exit(1)
