---
title: How to Convert a Horizontal Video to Vertical Without Cropping It
slug: horizontal-to-vertical-video-without-cropping
primaryKeyword: convert horizontal video to vertical
metaTitle: Convert Horizontal Video to Vertical Without Cropping
metaDescription: How to convert a horizontal video to vertical for Shorts, Reels and TikTok without cutting off the sides: fit, blurred background, or crop, and when to use each.
excerpt: Cropping a landscape video to vertical throws away about two-thirds of the picture. There is a better way to fill a 9:16 frame, and a few cases where cropping is still right.
keywords: convert horizontal video to vertical, landscape to portrait video, 16:9 to 9:16, reframe video for shorts, vertical video without cropping
---

Take a normal 16:9 video, the kind from a laptop, a webcam, a conference or most YouTube channels, and try to make it vertical. Do the obvious thing and crop it to 9:16, and you keep roughly the middle third of the picture. Everything left of centre and right of centre disappears.

If one person is talking in the middle of the frame, you may not notice. If there are two people at a table, a slide on the side, a product on the left, or someone who has leaned out of position, you have just cut them out of the clip.

Here is how to convert a horizontal video to vertical properly, and how to choose between the options.

## The numbers behind the problem

A 16:9 video that is 1920 pixels wide and 1080 tall has an aspect ratio of about 1.78. A vertical Short, Reel or TikTok is 9:16, which is 0.5625. To fill a 1080 by 1920 vertical frame from a landscape source by cropping, you can only keep a slice of the picture that is 608 pixels wide out of 1920. That is under a third.

That is not a small trim, it is the main reason clipped videos so often look wrong: someone is half out of the frame, or the speaker is talking to someone you cannot see.

## Option 1: Fit the whole picture and fill the rest

The most reliable fix is to leave the picture whole. Scale the video down until it fits the width of the vertical frame (a 16:9 video then becomes about 1080 by 608 pixels), centre it, and fill the space above and below.

What you put in that space is a choice:

- **A blurred, enlarged copy of the same video.** It is the most common look. The empty space is full of colour that matches the clip, so it does not look like black bars, and your eye stays on the sharp picture in the middle.
- **A solid colour or black.** Cleaner and more neutral, and it works well for slides or screen recordings, where a blur could be distracting.
- **A branded background or graphic.** Good if you want a consistent look across all your clips.

The downside is honest: the picture is smaller on screen than a crop would make it. In exchange, nothing is cut off and everyone in the shot is still there. For interviews, panels, podcasts with video, webinars and anything with more than one person or any on-screen content, this is usually the right call.

## Option 2: Crop to the speaker

Cropping is not always wrong. If the clip is a single person talking to camera, and they stay roughly in the centre, a crop gives you the biggest, most engaging picture, and the sides carry nothing you need.

The catch is that a fixed centre crop assumes the person stays put. Anyone who walks, leans, or sits slightly off-centre will drift out of the frame. Good editors fix that by following the speaker, moving the crop frame over the course of the clip. That takes either careful manual work or software that tracks the subject.

## Option 3: Re-shoot in vertical

If you know in advance that most of your audience will see the video on a phone, the best fix is not to need one: frame the shot with vertical in mind, or shoot a second take in portrait. This is not realistic for existing recordings, but it is worth remembering for the next one.

## Other things that can go wrong

A few details catch people out:

- **Phone videos stored sideways.** Many phones record a video in landscape and add a rotation flag, and some tools ignore it, so the picture comes out turned or squashed. A good tool reads the flag first, so a portrait video that was recorded this way is treated as the portrait video it is.
- **Non-square pixels.** Some older formats store pixels that are not square, so the true shape of the picture differs from its stored width and height. If you scale by the stored size, people look stretched.
- **Captions in the wrong place.** A fitted picture leaves a lot of room. Captions look best in the space just under the picture, clear of the buttons the app puts over the bottom of the screen, rather than printed over someone's face.
- **Export format.** Vertical clips should go out as an MP4 with H.264 video and AAC audio at 1080 by 1920, which every platform accepts.

## How we handle it

When you clip a video in Contento, the first thing the renderer does is measure the source: its real width and height, any rotation flag, and the shape of its pixels, so it knows the size the picture is actually shown at. By default it then fits the whole picture, centred, inside the vertical frame and fills the rest with a blurred copy of the video, with the captions placed in the space under the picture. If your source is already vertical, it fills the frame with no bars at all. Black bars instead of a blur is a setting we support, and the old centre crop is still there as an option for people who want it.

We test this the dull way: by rendering videos with a coloured stripe along every edge and checking that all four stripes survive in the result.

## Which option should you choose?

A quick way to decide:

| Your video | Best option |
|---|---|
| Two or more people, a panel, a podcast with video | Fit the whole picture |
| Slides, a product demo, a screen recording | Fit, usually with a plain background |
| One person talking to camera, centred | Crop, if you are happy to lose the sides |
| One person who moves around | Fit, or a tracked crop |
| Already vertical | Nothing to do |

If you are not sure, fit it. You can always crop tighter later. You cannot get back a person you cut out.

To see it on one of your own videos, [try Contento free](/signup). And for the rest of the process, from finding the moments to adding captions, read [how to turn a long video into short clips](/blog/turn-long-videos-into-short-clips).
