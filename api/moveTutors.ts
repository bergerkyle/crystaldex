// Move tutors, transcribed from the upstream map scripts (each tutor's
// `special MoveTutor` / `setval MOVETUTOR_*` blocks and price constants).
// Keys are upstream move constants.
export interface MoveTutor {
  location: string
  // Location page (a town; indoor tutor maps have no page of their own).
  region: string
  route: string
  cost: string
}

const tutor = (
  location: string,
  region: string,
  route: string,
  cost: string,
  moves: string[],
) => moves.map((move) => [move, { location, region, route, cost }] as const)

const MOVE_TUTORS = new Map<string, MoveTutor[]>()
for (const [move, info] of [
  ...tutor(
    'Goldenrod City',
    'johto',
    'GOLDENROD_CITY',
    '500 Game Corner coins',
    ['FLAMETHROWER', 'THUNDERBOLT', 'ICE_BEAM'],
  ),
  ...tutor(
    'Mauville City (Game Corner)',
    'hoenn',
    'MAUVILLE_CITY',
    '500 Game Corner coins',
    ['KNOCK_OFF', 'U_TURN', 'VOLT_SWITCH'],
  ),
  ...tutor(
    'Sootopolis City (Tutor House)',
    'hoenn',
    'SOOTOPOLIS_CITY',
    '¥8000',
    ['AQUA_TAIL', 'AQUA_RING'],
  ),
  ...tutor(
    'Verdanturf Town (Tutor House)',
    'hoenn',
    'VERDANTURF_TOWN',
    '¥8000',
    ['HEAL_BELL', 'SAFEGUARD'],
  ),
  ...tutor(
    'Mauville City (Challenge Hall)',
    'hoenn',
    'MAUVILLE_CITY',
    '¥8000',
    ['HELPING_HAND', 'TRICK_ROOM', 'TAILWIND', 'COACHING'],
  ),
  ...tutor('Saffron City (Challenge Hall)', 'kanto', 'SAFFRON_CITY', '¥8000', [
    'ELECTRO_WEB',
    'SNARL',
    'THUNDER_WAVE',
    'ENCORE',
  ]),
]) {
  MOVE_TUTORS.set(move, [...(MOVE_TUTORS.get(move) ?? []), info])
}

export function tutorsForMove(moveKey: string): MoveTutor[] {
  return MOVE_TUTORS.get(moveKey) ?? []
}
