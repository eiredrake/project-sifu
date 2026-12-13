# Neighborhood Watch Module

## Encounter | Reaction
1-5 | Hostile
6-8 | Beligerent
9-10 | Indifferent

## Die Roll | Creature
1 | Ghoul
2 | Mi'go
3 | Great Unclean One
4 | Star Spawn
5 | Formless Beast
6 | Corner Hound
7 | Hunter in the Dark
8 | Tentacled Horror
9 | Shoggoth
10 | The Hungerer

## | A | B | C | D | E | F | G | H | I | J
A |  |  |  |  |  |  |  |  |  |
B |  |  |  |  |  |  |  |  |  |
C |  |  |  |  |  |  |  |  |  |
D |  |  |  |  |  |  |  |  |  |
E |  |  |  |  |  |  |  |  |  |
F |  |  |  |  |  |  |  |  |  |
G |  |  |  |  |  |  |  |  |  |
H |  |  |  |  |  |  |  |  |  |
I |  |  |  |  |  |  |  |  |  |
J |  |  |  |  |  |  |  |  |  |

## Die Roll | Location
1 | Road
2 | Alley
3 | House
4 | Store
5 | Cemetery/Graveyard
6 | Sewer Entrance
7 | Park
8 | Garage
9 | Holy Place
10 | Parking Lot

## Die Roll | Contents |
1 | Nothing |
2-3 | Event |
4-6 | NPC Encounter |
7-9 | Hostile Encounter |
10 | Loot |

## Encounter | Reaction
1-3 | Hostile
4-5 | Beligerent
6-7 | Indifferent
8-9 | Friendly
10 | Helpful

## Die Roll | Civillian | Notes
1 | Child |
2 | Teenager |
3 | Doctor |
4 | Nurse |
5 | Lawyer |
6 | Police Officer |
7 | Fireman |
8 | Average Adult |
9 | Gang Member |
10 | Drug Dealer |

## Property | Value type | Example
Name | string | Edwardo the Bold
Health Pool | integer | 10
Power Pool | integer | 10
Sanity Pool | integer | 10
Strength | integer | 1-5
Dexterity | integer | 1-5
Inventory | array | { food: 1, water: 1} etc
Skills | array | { blades: 2, guns: 1} etc
Boons | array | { increased toughness: 1}
Banes | array | { bad eyesite: 1}
Avoid | integer | 1-10 value
Toughness | integer | 1-10 value
Sanity | integer | 1-10 value

## Skill | Cost per Level | Notes
Notice |  |
Lockpick |  |
Dodge |  |
Blades |  |
Martial Fighting |  |
Stealth |  |
Projectiles |  |
Drive |  |
Mechanical |  |
Electronics |  |

## All skill ratings start at 0 and range from 1 to 5.
Skills costs n+1 where n is the number you are buying.

## Consumable
Equipment
Armor
Clothing
Weapon
Vehicle
Tool

## 1 | Food
2 | Water
3 | Ammunition
4 | Medical Supplies
5 |
6 |
7 |
8 |
9 |
10 |

## 1 | Lockpicks
2 |
3 |
4 |
5 |
6 |
7 |
8 |
9 |
10 |

## Weapon | Base Damage | Tags | Notes
Hand to Hand | 0 | blunt, small |
Brass Nuckles | 1 | blunt, small |
Shard of Glass | 1 | sharp, slash, stab, small |
Broken Bottle | 1 | sharp, slash, stab, small |
Kitchen Knife | 1 | blade, sharp, slash, stab, small |
Combat Knife | 2 | blade, sharp, slash, stab, medium |
Hatchet | 1 | sharp, chop, small, tool |
Ax | 2 | sharp, chop, large, tool |
Cheap Sword | 2 | blade, sharp, slash, stab, large, fragile |
Real Sword | 2 | blade, sharp, slash, stab, large |
Baseball Bat | 2 | blunt, medium, sturdy |
Bo Staff | 2 | blunt, large, sturdy, wood |
Metal Pipe | 2 | blunt, medium, sturdy |
Screwdriver | 0 | stab, small, tool |

## All melee weapons get the following base tags: weapon, melee
All melee weapons do (BASE DAMAGE) + (STRENGTH or DEXTERITY) + (SKILL)

## Weapon | Base Damage | Tags | Notes
Bow | 1 | manual, short range |
Crossbow | 2 | manual, long range |
Compound Bow | 2 | manual, long range |
Small Pistol | 1 | short range |
Large Pistol | 2 | short range |
Shotgun | 3 | short range |
Carbine | 2 | medium range |
Rifle | 2 | long range |
Assault Rifle | 3 | long range |
Grenade | 4 | thrown, blast, short range | effects groups of enemies

## All ranged weapons get the following base tags: weapon, ranged
All ranged weapons do  (BASE DAMAGE) + (SKILL) + 1d10

## Statistic | Purpose |
Name | The name of the adversary |
Description | A text description (255 characters max) |
Health Pool | Tracks how much damage they can take |
Toughness | Subtracts from incoming damage |
Reaction | Adds to the initative roll |
Strength | Melee damage and block absorption |
Dexterity | Attack rolls and sets the base for fixed defense. |
Skills | Self explanatory |
Immunities | Damage types the adversary is immune to |
Resistances | Damage types the adversary subtracts from the damage | Listed as: Blunt(4) where 4 is the damage reduction
Vulnerabilities | Damage types that the adversary cannot use Toughness against. |
Weapons | Weapons the adversary is carrying |
Loot | Any loot the adversary may leave behind |

## Note: you cannot have both resistance and vulnerability to the same damage type
You also cannot have immunity and vulnerability to the same damage type.

## Die Roll | Event | Mechanics
1-3 | No event |
4-6 | Power failure | Anything with the 'electrical' tag without the 'battery' tag doesn't work
7-9 | Electrical Fire | Roll dex save.
10 | Blown transformer |
