import { Beat, Leg, pose } from './rig';
import { Layout } from './shared';

// The flight plan, written twice: once for a wide laptop frame, once for a tall phone frame.
// Same journey, same worlds, but every shot is composed for its screen.

export interface Plan { beats: Beat[]; legs: Leg[] }

export function plan(layout: Layout): Plan {
  return layout === 'ph' ? phone() : laptop();
}

function laptop(): Plan {
  const beats: Beat[] = [
    { id: 'rift', chapter: 0, dwell: 1.0, arrive: pose([0, 0, 30], [0, 0, 0], 38), leave: pose([0, 0, 28.6], [0, 0, 0], 38) },
    { id: 'stele', chapter: 1, dwell: 1.1, arrive: pose([2, 1.2, -58], [-2.5, -0.6, -82], 42), leave: pose([1.4, 1.0, -60.5], [-2.8, -0.6, -83], 42) },
    { id: 'timeline', chapter: 1, dwell: 1.0, arrive: pose([14, 0.4, -92], [16, 0.2, -116], 42), leave: pose([15.2, 0.3, -94], [16.4, 0.2, -117], 42) },
    { id: 'craft', chapter: 2, dwell: 1.25, arrive: pose([0, 12, -206], [0, 10.2, -232], 42), leave: pose([0, 11.8, -208.5], [0, 10.1, -233], 42) },
    { id: 'gate1', chapter: 3, dwell: 1.15, arrive: pose([-2, -8, -318], [-2, -7.2, -350], 42), leave: pose([-2, -8, -321.5], [-2, -7.3, -351], 42) },
    { id: 'gate2', chapter: 3, dwell: 1.0, arrive: pose([3, -6, -392], [3, -5.3, -424], 42), leave: pose([3, -6, -395.5], [3, -5.4, -425], 42) },
    { id: 'system', chapter: 4, dwell: 1.1, arrive: pose([-18, 14, -478], [0, 2, -560], 46), leave: pose([-17, 13.3, -482], [0, 2, -560], 46) },
    { id: 'p0', chapter: 4, dwell: 0.95, arrive: pose([-26, 4, -520], [-34, 2, -546], 42), leave: pose([-26.5, 4, -522], [-34.5, 2, -547], 42) },
    { id: 'p1', chapter: 4, dwell: 0.95, arrive: pose([-12, 0, -556], [-21, -1, -582], 42), leave: pose([-12.6, 0, -558], [-21.4, -1, -583], 42) },
    { id: 'p2', chapter: 4, dwell: 0.95, arrive: pose([8, -2, -584], [-1, -2.5, -610], 42), leave: pose([7.4, -2, -586], [-1.4, -2.5, -611], 42) },
    { id: 'p3', chapter: 4, dwell: 0.95, arrive: pose([26, 0, -612], [17, 0, -638], 42), leave: pose([25.4, 0, -614], [16.6, 0, -639], 42) },
    { id: 'p4', chapter: 4, dwell: 0.95, arrive: pose([40, 4, -642], [32, 6, -670], 42), leave: pose([39.4, 4, -644], [31.6, 6, -671], 42) },
    { id: 'horizon', chapter: 5, dwell: 1.6, arrive: pose([0, 6, -840], [0, -10, -900], 44), leave: pose([0, 5.4, -846], [0, -10, -900], 44) },
  ];
  const legs: Leg[] = [
    // dive through the rift
    { len: 1.5, via: [pose([0, 0, 8], [0, 0, -20], 46), pose([0.4, -0.4, -10], [-1, -1, -60], 54)] },
    // glide across the islands to the stones
    { len: 1.0, via: [pose([7, 1.4, -74], [14, 0.6, -104], 44)] },
    // rise out of the islands into the violet dark where the circles are
    { len: 1.6, via: [pose([18, 5, -126], [10, 9, -170], 50), pose([6, 11, -168], [0, 10.5, -220], 46)] },
    // fall through the clouds to the gates
    { len: 1.6, via: [pose([0, 7, -236], [0, -4, -282], 48), pose([-3, -5, -282], [-2, -7.5, -340], 44)] },
    // through the first gate
    { len: 1.0, via: [pose([0.6, -7.7, -352], [2.6, -6, -400], 50)] },
    // through the second gate, out into a young star system
    { len: 1.6, via: [pose([3, -5.2, -427], [0, -1, -470], 54), pose([-8, 6, -456], [0, 2, -560], 50)] },
    { len: 0.9, via: [] },
    { len: 0.8, via: [] },
    { len: 0.8, via: [] },
    { len: 0.8, via: [] },
    { len: 0.8, via: [] },
    // the long fall toward the black hole
    { len: 2.0, via: [pose([44, 8, -700], [20, 2, -820], 50), pose([16, 8, -790], [0, 0, -900], 46)] },
  ];
  return { beats, legs };
}

function phone(): Plan {
  const F = 64; // vertical field of view on a tall screen
  const beats: Beat[] = [
    { id: 'rift', chapter: 0, dwell: 1.0, arrive: pose([0, 0, 34], [0, 0, 0], F), leave: pose([0, 0, 32.6], [0, 0, 0], F) },
    { id: 'stele', chapter: 1, dwell: 1.15, arrive: pose([0, 1.0, -60], [-1, 0, -84], F), leave: pose([-0.3, 0.9, -62.5], [-1.1, 0, -85], F) },
    { id: 'timeline', chapter: 1, dwell: 1.1, arrive: pose([12, 0.4, -92], [14, 0.2, -116], F), leave: pose([12.4, 0.3, -94.5], [14.2, 0.2, -117], F) },
    // the array is a tower on a tall screen: the master circle, then two circles of skill per stop
    { id: 'craft', chapter: 2, dwell: 1.0, arrive: pose([0, 14, -206], [0, 13, -232], F), leave: pose([0, 13.8, -208], [0, 12.9, -233], F) },
    { id: 'craft2', chapter: 2, dwell: 0.95, arrive: pose([0, -13, -206], [0, -14, -232], F), leave: pose([0, -13.2, -208], [0, -14.1, -233], F) },
    { id: 'craft3', chapter: 2, dwell: 0.95, arrive: pose([0, -40, -206], [0, -41, -232], F), leave: pose([0, -40.2, -208], [0, -41.1, -233], F) },
    { id: 'craft4', chapter: 2, dwell: 0.95, arrive: pose([0, -67, -206], [0, -68, -232], F), leave: pose([0, -67.2, -208], [0, -68.1, -233], F) },
    { id: 'gates0', chapter: 3, dwell: 0.95, arrive: pose([-2, 6, -290], [-2, 5.4, -316], F), leave: pose([-2, 5.8, -292], [-2, 5.3, -317], F) },
    { id: 'gate1', chapter: 3, dwell: 1.15, arrive: pose([-2, -8, -316], [-2, -7.4, -350], F), leave: pose([-2, -8, -319.5], [-2, -7.4, -351], F) },
    { id: 'gate2', chapter: 3, dwell: 1.0, arrive: pose([3, -6, -390], [3, -5.4, -424], F), leave: pose([3, -6, -393.5], [3, -5.4, -425], F) },
    { id: 'system', chapter: 4, dwell: 1.1, arrive: pose([-10, 16, -486], [0, 2, -560], F), leave: pose([-9.5, 15.3, -489], [0, 2, -560], F) },
    { id: 'p0', chapter: 4, dwell: 0.95, arrive: pose([-26, 4, -518], [-32, 2, -548], F), leave: pose([-26.4, 4, -520], [-32.3, 2, -549], F) },
    { id: 'p1', chapter: 4, dwell: 0.95, arrive: pose([-12, 0, -554], [-18, -1, -584], F), leave: pose([-12.4, 0, -556], [-18.3, -1, -585], F) },
    { id: 'p2', chapter: 4, dwell: 0.95, arrive: pose([8, -2, -582], [2, -2.5, -612], F), leave: pose([7.6, -2, -584], [1.7, -2.5, -613], F) },
    { id: 'p3', chapter: 4, dwell: 0.95, arrive: pose([26, 0, -610], [20, 0, -640], F), leave: pose([25.6, 0, -612], [19.7, 0, -641], F) },
    { id: 'p4', chapter: 4, dwell: 0.95, arrive: pose([40, 4, -640], [34, 6, -672], F), leave: pose([39.6, 4, -642], [33.7, 6, -673], F) },
    { id: 'horizon', chapter: 5, dwell: 1.7, arrive: pose([0, 4, -838], [0, -15, -900], 66), leave: pose([0, 3.6, -843], [0, -15, -900], 66) },
  ];
  const legs: Leg[] = [
    { len: 1.5, via: [pose([0, 0, 9], [0, 0, -20], 70), pose([0, -0.4, -10], [-0.5, -0.8, -60], 70)] },
    { len: 1.0, via: [pose([6, 1.0, -76], [12, 0.4, -104], F)] },
    { len: 1.6, via: [pose([16, 6, -128], [8, 12, -172], 68), pose([5, 13, -170], [0, 13.2, -220], F)] },
    { len: 0.85, via: [] },
    { len: 0.85, via: [] },
    { len: 0.85, via: [] },
    // climb out of the bottom of the tower toward the gates
    { len: 1.8, via: [pose([0, -62, -236], [0, -40, -280], 66), pose([-2, -18, -268], [-2, 4, -312], 66)] },
    // drop from the tablet down to the first gate
    { len: 1.0, via: [pose([-2, -1, -303], [-2, -7.5, -340], 66)] },
    { len: 1.0, via: [pose([-1.6, -7.4, -352], [2, -6, -400], 70)] },
    { len: 1.6, via: [pose([3, -5.2, -427], [0, -1, -470], 72), pose([-6, 8, -460], [0, 2, -560], 68)] },
    { len: 0.9, via: [] },
    { len: 0.8, via: [] },
    { len: 0.8, via: [] },
    { len: 0.8, via: [] },
    { len: 0.8, via: [] },
    { len: 2.0, via: [pose([44, 8, -700], [20, 2, -820], 66), pose([14, 7, -788], [0, 0, -900], 66)] },
  ];
  return { beats, legs };
}
