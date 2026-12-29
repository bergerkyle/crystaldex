// Move tutors, transcribed from the upstream map scripts (each tutor's
// `special MoveTutor` / `setval MOVETUTOR_*` blocks and price constants).
// Keys are upstream move constants.
export interface MoveTutor {
  location: string
  cost: string
}

const tutor = (location: string, cost: string, moves: string[]) =>
  moves.map((move) => [move, { location, cost }] as const)

const MOVE_TUTORS = new Map<string, MoveTutor[]>()
for (const [move, info] of [
  ...tutor('Goldenrod City', '500 Game Corner coins', [
    'FLAMETHROWER',
    'THUNDERBOLT',
    'ICE_BEAM',
  ]),
  ...tutor('Mauville City (Game Corner)', '500 Game Corner coins', [
    'KNOCK_OFF',
    'U_TURN',
    'VOLT_SWITCH',
  ]),
  ...tutor('Sootopolis City (Tutor House)', '¥8000', [
    'AQUA_TAIL',
    'AQUA_RING',
  ]),
  ...tutor('Verdanturf Town (Tutor House)', '¥8000', [
    'HEAL_BELL',
    'SAFEGUARD',
  ]),
  ...tutor('Mauville City (Challenge Hall)', '¥8000', [
    'HELPING_HAND',
    'TRICK_ROOM',
    'TAILWIND',
    'COACHING',
  ]),
  ...tutor('Saffron City (Challenge Hall)', '¥8000', [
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
