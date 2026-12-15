#!/usr/bin/env python3
"""Generate comprehensive fixtures in ObsidianPlugin/test-vault/ covering
all current Bloomnote Markdown export formats (portable HTML-comment blocks,
flat-schema bn: fences, and legacy compatibility blocks).
Uses Python 3 stdlib only.
"""

from __future__ import annotations

import datetime as dt
import json
import math
import os
import struct
import wave
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VAULT = os.path.join(ROOT, "test-vault")
os.makedirs(os.path.join(VAULT, ".obsidian"), exist_ok=True)


def make_png(w: int, h: int, rgb: tuple[int, int, int]) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


def make_sketch_png(w: int = 420, h: int = 160) -> bytes:
    """Draw a simple dark-ink sine wave sketch on transparent-like light canvas."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    rows = []
    for y in range(h):
        row = bytearray([0])
        for x in range(w):
            wave_y = h / 2 + math.sin(x / 24.0) * 38.0
            wave_y2 = h / 2 + math.cos(x / 35.0) * 24.0
            ink = abs(y - wave_y) < 3.2 or abs(y - wave_y2) < 2.2
            if ink:
                row.extend((28, 36, 56, 255))
            else:
                row.extend((255, 255, 255, 0))
        rows.append(bytes(row))
    raw = b"".join(rows)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


def make_wav(path: str, duration_sec: float = 2.0, sample_rate: int = 16000) -> None:
    """Generate a gentle 2-second chord chime WAV so voice playback works in Obsidian."""
    n = int(duration_sec * sample_rate)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(n):
            t = i / sample_rate
            env = math.exp(-t * 1.8) * min(1.0, t * 25.0)
            s = (
                0.5 * math.sin(2 * math.pi * 440.0 * t)
                + 0.3 * math.sin(2 * math.pi * 554.37 * t)
                + 0.2 * math.sin(2 * math.pi * 659.25 * t)
            )
            val = int(max(-32767, min(32767, s * env * 12000)))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))


def write(name: str, data: bytes | str) -> None:
    path = os.path.join(VAULT, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb" if isinstance(data, bytes) else "w", encoding=None if isinstance(data, bytes) else "utf-8") as f:
        f.write(data)


# Images & media sidecars
write("cover-image.png", make_png(800, 320, (59, 70, 92)))
write("photo-1.png", make_png(400, 400, (198, 124, 94)))
write("photo-2.png", make_png(400, 400, (100, 151, 151)))
write("photo-3.png", make_png(400, 400, (133, 112, 155)))
write("photo-4.png", make_png(400, 400, (222, 76, 79)))
write("photo-5.png", make_png(400, 400, (252, 184, 39)))
write("photo-6.png", make_png(400, 400, (62, 134, 167)))
write("countdown-bg.png", make_png(600, 200, (43, 100, 81)))
write("link-icon.png", make_png(64, 64, (59, 70, 92)))
write("link-hero.png", make_png(640, 360, (73, 89, 118)))
write("music-artwork.png", make_png(200, 200, (224, 143, 165)))
write("podcast-artwork.png", make_png(200, 200, (136, 74, 168)))
write("capit-sticker.png", make_png(200, 200, (245, 191, 86)))
write("sketch-preview.png", make_sketch_png())
write("sketch.drawing", b"\x00PKDrawing-stub")
make_wav(os.path.join(VAULT, "voice-sample.wav"))

# Minimal valid single-page PDF
write(
    "report.pdf",
    b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
    b"2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n"
    b"3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\n"
    b"xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n"
    b"0000000054 00000 n \n0000000105 00000 n \n"
    b"trailer<</Size 4/Root 1 0 R>>\nstartxref\n171\n%%EOF\n",
)
write("archive.zip", b"PK\x05\x06" + b"\x00" * 18)

# Matching target note for `bn:nestedpage` / `bloomnote://page/`
write(
    "子页面标题.md",
    "# 子页面标题\n\n这是来自 Bloomnote 嵌套笔记链接跳转的目标页面。\n",
)

# Workout GPS route archive (HealthKitRouteArchive JSON)
gps_loop = []
for step in range(40):
    theta = (step / 39.0) * 2.0 * math.pi
    gps_loop.append({
        "latitude": round(35.6762 + 0.004 * math.sin(theta) + 0.0012 * math.sin(2 * theta), 6),
        "longitude": round(139.6503 + 0.0055 * math.cos(theta), 6),
    })
write("gps-run.json", json.dumps({"segments": [gps_loop]}))

# Route polyline sidecar ([[Coordinate]])
route_poly = [
    [
        {"latitude": 35.6762, "longitude": 139.6503},
        {"latitude": 35.6745, "longitude": 139.6580},
        {"latitude": 35.6710, "longitude": 139.6690},
        {"latitude": 35.6675, "longitude": 139.6830},
        {"latitude": 35.6640, "longitude": 139.6982},
    ],
    [
        {"latitude": 35.6640, "longitude": 139.6982},
        {"latitude": 35.6685, "longitude": 139.7010},
        {"latitude": 35.6712, "longitude": 139.7045},
    ],
]
write("route-polyline.json", json.dumps(route_poly))

# Legacy WeatherKit Measurement statics sidecar
def deg_c(val: float) -> dict:
    return {"value": val, "unit": {"symbol": "°C", "converter": {"coefficient": 1, "constant": 273.15}}}

now = dt.datetime.now(dt.timezone.utc).replace(minute=0, second=0, microsecond=0)
apple_now = (now - dt.datetime(2001, 1, 1, tzinfo=dt.timezone.utc)).total_seconds()
write(
    "weather-statics.json",
    json.dumps({
        "currentWeather": {
            "date": apple_now,
            "temperature": deg_c(27.4),
            "symbolName": "sun.max.fill",
            "condition": "Clear",
        },
        "dailyForecast": {
            "forecast": [{
                "date": apple_now,
                "highTemperature": deg_c(31.0),
                "lowTemperature": deg_c(24.0),
                "symbolName": "cloud.sun.fill",
                "condition": "Partly Cloudy",
            }]
        },
        "hourlyForecast": {"forecast": []},
    }),
)

# Dynamic dates for countdowns, tasks, and weather forecasts
today_utc = now.replace(hour=0)
iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:%S.000Z")
future_due = today_utc + dt.timedelta(days=28)
past_start = today_utc - dt.timedelta(days=12)
past_one = today_utc - dt.timedelta(days=1)
overdue_task = now - dt.timedelta(hours=3)
upcoming_task = now + dt.timedelta(days=2, hours=4)

# Build 7-day forecast pipe lines
forecast_days = [
    (0, 16, 25, "Sunny", "sun.max.fill"),
    (1, 15, 23, "Partly Cloudy", "cloud.sun.fill"),
    (2, 13, 20, "Rain", "cloud.rain.fill"),
    (3, 12, 19, "Showers", "cloud.drizzle.fill"),
    (4, 14, 24, "Clear", "sun.max.fill"),
    (5, 17, 28, "Hot", "sun.max.fill"),
    (6, 18, 29, "Thunderstorm", "cloud.bolt.rain.fill"),
]
forecast_lines = "\n".join(
    f"day.{i + 1}: {iso(today_utc + dt.timedelta(days=off))} | {lo}..{hi} | {cond} | {sym}"
    for i, (off, lo, hi, cond, sym) in enumerate(forecast_days)
)

hour_lines = "\n".join(
    f"hour.{i + 1}: {iso(now + dt.timedelta(hours=i))} | {20 + (i % 6)} | Clear | {'moon.stars.fill' if (now.hour + i) % 24 >= 20 or (now.hour + i) % 24 < 6 else 'sun.max.fill'}"
    for i in range(12)
)

# Obsidian vault config
write(".obsidian/community-plugins.json", json.dumps(["bloomnote-blocks"], indent=2))
write(".obsidian/app.json", json.dumps({}, indent=2))

# Comprehensive fixture document exercising EVERY current + legacy Bloomnote block
all_blocks_md = f"""```bn:cover
image: ./cover-image.png
displayMode: header
title: Bloomnote All Blocks Showcase
titleColor: white
```

```bn:page-info
isFavorite: true
isStickOnTop: false
```

# Bloomnote Markdown 渲染全景测试

本测试笔记覆盖 Bloomnote 最新导出规范中的 **24 种块**、**便携式 HTML 注释语法**、**扁平字段格式** 以及 **旧版 JSON 兼容格式**。

正文行内样式示例：<mark style="background-color: #FFF59D">黄色高亮</mark>、<span style="color: #C62828">红色文字</span>、<mark style="background-color: #FFF59D; color: #C62828">黄底红字</mark>、<u>下划线</u>、<small>小字说明</small>。

---

## 1. 定时任务（便携注释 & 多行围栏）

- [ ] 整理旅行照片并导出 PDF
  <!-- bn:task dueAt="{iso(overdue_task)}" remindAt="{iso(overdue_task - dt.timedelta(minutes=30))}" priority="urgent" isDue="true" -->
- [ ] 预约体检并同步日程
  <!-- bn:task dueAt="{iso(upcoming_task)}" priority="medium" -->
- [x] 已完成任务（不显示过期红标）
  <!-- bn:task dueAt="{iso(overdue_task)}" priority="low" -->

```bn:task
text: `%多行定时任务第一行\\n第二行带**粗体**与详情说明
checked: false
dueAt: {iso(upcoming_task)}
remindAt: {iso(upcoming_task - dt.timedelta(hours=1))}
priority: high
isDue: false
indent: 0
```

## 2. 心情 `bn:mood`（新版 MoodRecord + 旧版）

```bn:mood
emotion: face10
date: {iso(now)}
valence: 0.85
labels: Joyful, Grateful, Excited
associations: Travel, Friends, Weather
timeZone: Asia/Shanghai
text: `%今天阳光正好，和朋友散步聊天，心情超级棒！\\n记录下这个时刻。
```

```bn:mood
emotion: face16
text: 旧版纯表情与文字格式
```

## 3. 分割线 `bn:divider`

```bn:divider
style: regular
```

```bn:divider
style: dash
```

```bn:divider
style: thin
```

```bn:divider
style: thick
```

```bn:divider
style: emoji
emoji: 🌸
```

## 4. 倒计时 `bn:countdown`（未来 / 当天 / 过去 / 背景图）

```bn:countdown
text: 日本秋季旅行
dueDate: {iso(future_due)}
startDate: {iso(past_start)}
ringColor: seaSand
titleColor: tint3
```

```bn:countdown
text: 就在今天！
dueDate: {iso(today_utc)}
startDate: {iso(past_start)}
ringColor: sunBurst
```

```bn:countdown
text: 上线纪念（带背景图 55% 遮罩）
dueDate: {iso(past_one)}
startDate: {iso(past_start)}
ringColor: blushPetal
backgroundImage: ./countdown-bg.png
```

## 5. 天气 `bn:weather`（4 种样式 + 旧版 statics）

```bn:weather
placeName: Tokyo
style: current
date: {iso(now)}
temperatureC: 24.6
condition: Clear
symbolName: sun.max.fill
day.1: {iso(today_utc)} | 16..25 | Clear | sun.max.fill
```

```bn:weather
placeName: Tokyo
style: forecast
date: {iso(now)}
temperatureC: 22.0
condition: Clear
symbolName: sun.max.fill
{forecast_lines}
source: user
```

```bn:weather
placeName: Tokyo
style: hour
{hour_lines}
```

```bn:weather
placeName: Kyoto
style: day
day.1: {iso(today_utc)} | 14..22 | Partly Cloudy | cloud.sun.fill
```

```bn:weather
place: {{"title":"Shanghai (Legacy statics)"}}
statics: ./weather-statics.json
```

## 6. 健康 `bn:health`（扁平运动+GPS路线 / 睡眠 / 完整三环 / 部分活动）

```bn:health
date: {iso(now)}
workoutType: Outdoor Run
workoutIcon: figure.run
workoutId: 11111111-2222-3333-4444-555555555555
workoutStartDate: {iso(now - dt.timedelta(hours=2))}
workoutEndDate: {iso(now - dt.timedelta(hours=1, minutes=18))}
workoutDuration: 42
workoutDistance: 7.45
workoutCalories: 468
workoutAverageHeartRate: 152
workoutRouteOwner: 11111111-2222-3333-4444-555555555555
workoutRoute: ./gps-run.json
```

```bn:health
date: {iso(today_utc)}
sleepStartDate: {iso(today_utc - dt.timedelta(hours=1))}
sleepEndDate: {iso(today_utc + dt.timedelta(hours=6, minutes=30))}
sleepTotalDuration: 26700
sleepStageMinutes: awake=15, rem=95, core=255, deep=80
```

```bn:health
date: {iso(today_utc)}
moveCurrent: 540
moveGoal: 500
exerciseCurrent: 38
exerciseGoal: 30
standCurrent: 11
standGoal: 12
stepCounting: 9640
distance: 6.82
```

```bn:health
date: {iso(today_utc)}
moveCurrent: 310
moveGoal: 500
stepCounting: 4200
```

## 7. 音乐 `bn:music` / 通用媒体 `bn:media` / 播客 `bn:podcast`

```bn:music
title: Nocturne in E-flat Major
artist: Frédéric Chopin
album: Complete Nocturnes
duration: 274
url: https://music.apple.com/song/123456
artwork: ./music-artwork.png
artworkBgColor: 261F33
artworkPrimaryColor: F5F1FF
artworkSecondaryColor: C2B8D9
```

```bn:music
title: 夜曲（手动条目）
artist: 周杰伦
album: 十一月的萧邦
duration: 226
url: https://music.163.com/song?id=185809
notes: 经典前奏
artwork: ./music-artwork.png
```

```bn:media
mediaType: ebook
title: The Design of Everyday Things
subtitle: Revised and Expanded Edition
artist: Don Norman
viewURL: https://book.douban.com/subject/26369699/
artwork: ./music-artwork.png
```

```bn:podcast
mediaType: podcast
mediaId: xyz-ep-001
title: 聊聊独立开发与本地优先笔记工具
subtitle: Vol. 42 · 设计与工程
artist: 产品沉思录
viewURL: https://www.xiaoyuzhoufm.com/episode/example
artwork: ./podcast-artwork.png
```

## 8. 录音 `bn:voice`（便携链接+注释，含可播放 WAV 与时间戳字幕）

[产品评审语音记录](./voice-sample.wav)
<!-- bn:voice
recordedAt: {iso(now)}
recordingPlaceName: 上海市静安区
duration: 2.0
showText: true
waveform: [{{"sample":0.2}},{{"sample":0.55}},{{"sample":0.85}},{{"sample":0.4}},{{"sample":0.95}},{{"sample":0.65}},{{"sample":0.3}},{{"sample":0.75}},{{"sample":0.5}},{{"sample":0.25}}]
transcriptCues: [{{"startTime":0,"endTime":1.0,"text":"第一句：点击波形可以播放示例音频。"}},{{"startTime":1.0,"endTime":2.0,"text":"第二句：点击时间戳条目可直接跳转播放。"}}]
-->

## 9. 图片、拼图与幻灯片（便携注释 & 围栏）

<!-- bn:collage size="medium" -->
![](./photo-1.png)
![](./photo-2.png)
![](./photo-3.png)
![](./photo-4.png)
![](./photo-5.png)
![](./photo-6.png)
<!-- /bn:collage -->

<!-- bn:slide size="medium" -->
![](./photo-1.png)
![](./photo-2.png)
![](./photo-3.png)
<!-- /bn:slide -->

![](./photo-1.png)
<!-- bn:image size="small" -->

```bn:image
displayMode: collage
imageSize: {{"large":{{}}}}
description: 围栏模式 5 图拼图（点击任意图片放大预览）
attachments: [{{"image":"./photo-1.png","description":"第一张配图"}},{{"image":"./photo-2.png"}},{{"image":"./photo-3.png"}},{{"image":"./photo-4.png"}},{{"image":"./photo-5.png"}}]
```

## 10. 链接预览（便携注释 Large & 围栏 Small）

[Bloomnote 官网](https://bloomnote.app)
<!-- bn:link displayMode="large" success="true" icon="./link-icon.png" image="./link-hero.png" -->

```bn:link
url: https://obsidian.md
title: Obsidian — Sharpen your thinking
displayMode: {{"small":{{}}}}
icon: ./link-icon.png
```

## 11. 文件与 PDF（便携链接 & 围栏）

[2026 年度总结.pdf](./report.pdf)

[素材归档.zip](./archive.zip)

```bn:pdf
title: 扫描文档示例.pdf
document: ./report.pdf
```

## 12. 地点 `bn:location` & 海拔 `bn:altitude`

```bn:location
title: 東京駅
subtitle: 千代田区丸の内 1 丁目
latitude: 35.6812
longitude: 139.7671
```

```bn:altitude
style: 3
altitude: 3776
pressure: 64.2
speed: 1.45
latitude: 35.3606
longitude: 138.7274
geocodeLocation: Mount Fuji, Shizuoka
sunrise: {iso(today_utc.replace(hour=5, minute=12))}
sunset: {iso(today_utc.replace(hour=17, minute=48))}
altitudeUnit: meter
gpsDisplayType: dms
pressureUnit: mBar
```

```bn:altitude
style: 4
sunrise: {iso(today_utc.replace(hour=5, minute=12))}
```

```bn:altitude
style: 5
sunset: {iso(today_utc.replace(hour=17, minute=48))}
```

## 13. 行程路线 `bn:route`（扁平 `stop.N` + 折线 + 待办 + 总距离）

```bn:route
title: 东京半日散步
transport: walking
tripStartDate: {iso(today_utc)}
distances: [1850, 1240]
polyline: ./route-polyline.json
stop.1: {{"name":"明治神宮","address":"渋谷区代々木神園町 1-1","coordinate":{{"latitude":35.6762,"longitude":139.6503}},"startTime":"{iso(today_utc.replace(hour=9))}","endTime":"{iso(today_utc.replace(hour=10, minute=30))}","note":"清晨鸟居光线很好，适合拍照。","checklists":[{{"text":"御守","isComplete":true}},{{"text":"参道散步","isComplete":false}}]}}
stop.2: {{"name":"代々木公園","address":"渋谷区代々木神園町 2-1","coordinate":{{"latitude":35.6640,"longitude":139.6982}},"time":"{iso(today_utc.replace(hour=11))}","note":"草坪野餐与手冲咖啡。"}}
stop.3: {{"name":"表参道","address":"港区北青山","coordinate":{{"latitude":35.6712,"longitude":139.7045}},"note":"建筑巡礼与书店。"}}
```

## 14. Logger 记录 `bn:logger`（扁平 `field.N` 覆盖全部 10 种字段类型）

```bn:logger
startDate: {iso(now - dt.timedelta(minutes=45))}
endDate: {iso(now)}
isAddTimeRange: true
template: {{"id":"tpl-coffee","name":"手冲咖啡","iconName":"cup.and.saucer.fill","eventType":"timeRange","customFieldDefinitions":[{{"id":"f1","name":"粉量","fieldType":"numerical","unit":"g"}},{{"id":"f2","name":"产区","fieldType":"singleSelection","optionColors":{{"埃塞俄比亚":"#DE4C4F"}}}},{{"id":"f3","name":"风味","fieldType":"multiSelection","optionColors":{{"花香":"#884AA8","柑橘":"#FCB827"}}}},{{"id":"f4","name":"笔记","fieldType":"text"}},{{"id":"f5","name":"冰手冲","fieldType":"switch"}},{{"id":"f6","name":"评分","fieldType":"rating"}},{{"id":"f7","name":"参考","fieldType":"link"}},{{"id":"f8","name":"地点","fieldType":"location"}}]}}
field.1: {{"id":"f1","type":"numerical","value":15}}
field.2: {{"id":"f2","type":"singleSelection","value":"埃塞俄比亚"}}
field.3: {{"id":"f3","type":"multiSelection","value":["花香","柑橘"]}}
field.4: {{"id":"f4","type":"text","value":"浅烘水洗，92°C 闷蒸 30 秒，尾韵清甜。"}}
field.5: {{"id":"f5","type":"switch","value":true}}
field.6: {{"id":"f6","type":"rating","value":5}}
field.7: {{"id":"f7","type":"link","value":"https://bloomnote.app"}}
field.8: {{"id":"f8","type":"location","value":{{"title":"Blue Bottle Kiyosumi","latitude":35.6821,"longitude":139.8012}}}}
capits: [{{"id":"c1","imageRef":"./capit-sticker.png","kindRaw":1}}]
```

## 15. CapIt 贴纸 & 手绘 `bn:sketch`（便携注释语法）

![CapIt 贴纸](./capit-sticker.png)
<!-- bn:capit {{"imageRef":"./capit-sticker.png","displaySize":{{"medium":{{}}}},"note":"贴纸旁的 **富文本笔记**，支持 *斜体* 与高亮。"}} -->

![](./sketch-preview.png)
<!-- bn:sketch drawing="./sketch.drawing" -->

```bn:sketch
drawing: ./sketch.drawing
```

## 16. 公式 `bn:latex` & 嵌套页面 `bn:nestedpage`

```bn:latex
text: \\int_{{-\\infty}}^{{\\infty}} e^{{-x^2}}\\,dx = \\sqrt{{\\pi}}
```

[子页面标题](bloomnote://page/page-001)

```bn:nestedpage
pageId: page-001
title: 子页面标题
subtitle: 点击跳转到同目录的 子页面标题.md
```

## 17. 空占位块与无表头表格

[bn:image-placeholder]

[bn:voice-placeholder]

| | |
|---|---|
| 无表头第一行左 | 无表头第一行右 |
| 无表头第二行左 | 无表头第二行右 |

## 18. 兜底验证（缺失资源 / 未知 tag）

```bn:image
attachments: [{{"image":"./does-not-exist.png"}}]
```

```bn:weather
placeName: Missing Data City
```

```bn:unknowntag
foo: bar
baz: 42
```
"""

write("All Blocks.md", all_blocks_md)
print(f"Fixtures written to {VAULT}")
