import type { model } from "@coderline/alphatab";
import type { AlphaTabLib } from "./alphatab-loader";

const PERCUSSION_CHANNEL = 9;

export function hasMultiStaffTrack(score: model.Score): boolean {
	return score.tracks.some((track) => track.staves.length > 1);
}

function staffLabel(trackName: string, staffIndex: number, staffCount: number): string {
	const label = staffCount === 2 ? (staffIndex === 0 ? "Upper staff" : "Lower staff") : `Staff ${staffIndex + 1}`;
	// The track name only helps to tell instruments apart; a lone piano is just its two staves.
	const name = trackName.trim();
	return name ? `${name}: ${label}` : label;
}

/**
 * Turns every staff of a multi-staff track (a piano's two hands) into a track of its own, so staves can be
 * shown and muted one by one. alphaTab mutes by MIDI channel, so each new track gets a free channel;
 * a track is left whole when there are not enough channels.
 */
export function splitStaves(lib: AlphaTabLib, score: model.Score): void {
	const used = new Set<number>([PERCUSSION_CHANNEL]);
	for (const track of score.tracks) {
		used.add(track.playbackInfo.primaryChannel);
		used.add(track.playbackInfo.secondaryChannel);
	}
	const free: number[] = [];
	for (let channel = 0; channel < 16; channel++) if (!used.has(channel)) free.push(channel);

	const severalTracks = score.tracks.length > 1;
	const tracks: model.Track[] = [];
	for (const track of score.tracks) {
		const staves = track.staves;
		if (staves.length < 2 || free.length < staves.length - 1) {
			tracks.push(track);
			continue;
		}

		const trackName = severalTracks ? track.name : "";
		track.staves = [];
		staves.forEach((staff, index) => {
			let part = track;
			if (index > 0) {
				const channel = free.shift() ?? track.playbackInfo.primaryChannel;
				part = new lib.model.Track();
				part.shortName = track.shortName;
				part.color = track.color;
				part.playbackInfo.program = track.playbackInfo.program;
				part.playbackInfo.bank = track.playbackInfo.bank;
				part.playbackInfo.port = track.playbackInfo.port;
				part.playbackInfo.volume = track.playbackInfo.volume;
				part.playbackInfo.balance = track.playbackInfo.balance;
				part.playbackInfo.primaryChannel = channel;
				part.playbackInfo.secondaryChannel = channel;
			}
			part.name = staffLabel(trackName, index, staves.length);
			part.addStaff(staff);
			tracks.push(part);
		});
	}

	score.tracks = [];
	for (const track of tracks) score.addTrack(track);
}
