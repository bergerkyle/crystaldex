import type { CSSProperties } from 'react'
import type { ShinyPalette } from './pokemon'

export interface Blessing {
  id: string
  label: string
  palette: ShinyPalette
}

// Palettes from MonColorPalettes in the upstream engine/gfx/color.asm
// (light, dark), converted from 5-bit GBC channels.
// Legendary blessings (which need a Marvel Scale) come first.
export const BLESSINGS: Blessing[] = [
  { id: 'rayquaza', label: "Rayquaza's Blessing", palette: { color1: '#efd748', color2: '#389f50' } },
  { id: 'kyogre', label: "Kyogre's Blessing", palette: { color1: '#70a7f7', color2: '#cf3848' } },
  { id: 'groudon', label: "Groudon's Blessing", palette: { color1: '#ef6040', color2: '#686070' } },
  { id: 'jirachi', label: "Jirachi's Blessing", palette: { color1: '#f7ef78', color2: '#48a7d7' } },
  { id: 'hooh', label: "Ho-Oh's Blessing", palette: { color1: '#f7c738', color2: '#df4038' } },
  { id: 'lugia', label: "Lugia's Blessing", palette: { color1: '#d7dff7', color2: '#5880df' } },
  { id: 'celebi', label: "Celebi's Blessing", palette: { color1: '#bff780', color2: '#409fbf' } },
  { id: 'mewtwo', label: "Mewtwo's Blessing", palette: { color1: '#dfcff7', color2: '#9f60cf' } },
  { id: 'mew', label: "Mew's Blessing", palette: { color1: '#f7b7df', color2: '#709ff7' } },
  { id: 'fighting', label: 'Fighting Blessing', palette: { color1: '#e78050', color2: '#9f3828' } },
  { id: 'flying', label: 'Flying Blessing', palette: { color1: '#afcff7', color2: '#6080df' } },
  { id: 'poison', label: 'Poison Blessing', palette: { color1: '#d780e7', color2: '#9740af' } },
  { id: 'ground', label: 'Ground Blessing', palette: { color1: '#e7bf68', color2: '#a77038' } },
  { id: 'rock', label: 'Rock Blessing', palette: { color1: '#c7af70', color2: '#877048' } },
  { id: 'bug', label: 'Bug Blessing', palette: { color1: '#b7d730', color2: '#689720' } },
  { id: 'ghost', label: 'Ghost Blessing', palette: { color1: '#af8fef', color2: '#6848a7' } },
  { id: 'steel', label: 'Steel Blessing', palette: { color1: '#b7bfd7', color2: '#7880a7' } },
  { id: 'fire', label: 'Fire Blessing', palette: { color1: '#f7b738', color2: '#df5020' } },
  { id: 'water', label: 'Water Blessing', palette: { color1: '#78b7f7', color2: '#3868df' } },
  { id: 'grass', label: 'Grass Blessing', palette: { color1: '#9fe758', color2: '#409f38' } },
  { id: 'electric', label: 'Electric Blessing', palette: { color1: '#f7df38', color2: '#df8f18' } },
  { id: 'psychic', label: 'Psychic Blessing', palette: { color1: '#f79f87', color2: '#9758bf' } },
  { id: 'ice', label: 'Ice Blessing', palette: { color1: '#b7eff7', color2: '#58a7df' } },
  { id: 'dragon', label: 'Dragon Blessing', palette: { color1: '#9f80f7', color2: '#6040cf' } },
  { id: 'dark', label: 'Dark Blessing', palette: { color1: '#978780', color2: '#585060' } },
  { id: 'fairy', label: 'Fairy Blessing', palette: { color1: '#f78fbf', color2: '#c7488f' } },
]

export type SpriteColor = 'default' | 'shiny' | string

export function resolveSpritePalette(
  color: SpriteColor,
  shinyPalette: ShinyPalette | null,
  inverted = false,
): ShinyPalette | null {
  const palette =
    color === 'default'
      ? null
      : color === 'shiny'
        ? shinyPalette
        : BLESSINGS.find((b) => b.id === color)?.palette ?? null
  if (!palette || !inverted) return palette
  return { color1: palette.color2, color2: palette.color1 }
}

export function ColorOptions() {
  return (
    <>
      <option value="default">Default</option>
      <option value="shiny">Shiny</option>
      <optgroup label="Legendary blessings (Marvel Scale)">
        {BLESSINGS.slice(0, 9).map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Type blessings">
        {BLESSINGS.slice(9).map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </optgroup>
    </>
  )
}

const SHINY_GOLD = '#f5c542'

function readableTextColor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#1a1a1a' : '#ffffff'
}

// Background for the color dropdown: gold for shiny, the blessing's light
// color for blessings, and the default look otherwise.
export function colorSelectStyle(color: SpriteColor): CSSProperties | undefined {
  const background =
    color === 'shiny'
      ? SHINY_GOLD
      : BLESSINGS.find((b) => b.id === color)?.palette.color1
  if (!background) return undefined
  return { backgroundColor: background, color: readableTextColor(background) }
}
