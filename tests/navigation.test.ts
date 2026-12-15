import {it,expect} from 'vitest';
import {command,createGame,resources,neighbors,home,workshop,fishingSpot,distance} from '../src/game';
import {routeTo,canMove,clear} from '../src/navigation';
function follow(s:ReturnType<typeof createGame>,target:{x:number;y:number}){
 const path=routeTo(s,target);expect(path).not.toBeNull();
 for(const p of path!){while(distance(s.player,p)>1e-6){const d=distance(s.player,p),step=Math.min(5,d),next={x:s.player.x+(p.x-s.player.x)*step/d,y:s.player.y+(p.y-s.player.y)*step/d};expect(canMove(s,s.player,next)).toBe(true);s.player=next;}}
 return distance(s.player,target);
}
it('reaches each resource, neighbor, worktable, home and dock without walking through scenery',()=>{
 for(const target of [...resources,...neighbors,home,workshop,fishingSpot]){const s=createGame();expect(follow(s,target)).toBeLessThanOrEqual(75);expect(clear(s,s.player)).toBe(true);}
});
it('routes out of old save positions inside solid trees and furniture and preserves unreachable destinations',()=>{
 const s=createGame();s.player={x:400,y:330};expect(follow(s,resources[1])).toBeLessThanOrEqual(75);
 s.decorations.push({id:1,kind:'bench',x:s.player.x,y:s.player.y});expect(follow(s,workshop)).toBeLessThanOrEqual(75);
 expect(routeTo(s,{x:895,y:335})).toBeNull();
});
it('supports the gather, craft, place, talk and fishing loop with persisted progress',async()=>{
 const {command,placementValid}=await import('../src/game');const {Rod}=await import('../src/fishing');const {encodeSave,decodeSave}=await import('../src/save');let s=createGame();
 for(const id of ['tree-1','tree-2','tree-3','rock-1','flower-1']){const target=resources.find(r=>r.id===id)!;follow(s,target);s=command(s,{type:'gather',id}).state;}
 expect(s.bag.wood).toBe(6);expect(s.bag.stone).toBe(2);expect(s.bag.fiber).toBe(2);
 follow(s,workshop);s=command(s,{type:'craft',kind:'rod'}).state;s=command(s,{type:'craft',kind:'bench'}).state;expect(s.bag.rod).toBe(1);expect(s.bag.bench).toBe(1);
 let spot:{x:number;y:number}|undefined;for(let y=100;y<750&&!spot;y+=10)for(let x=100;x<1100;x+=10)if(placementValid(s,{x,y})){spot={x,y};break;}
 expect(spot).toBeDefined();s=command(s,{type:'place',kind:'bench',...spot!}).state;expect(s.decorations).toHaveLength(1);
 follow(s,neighbors[0]);s=command(s,{type:'talk',id:'pip'}).state;expect(s.welcomed).toBe(true);
 follow(s,fishingSpot);const r=new Rod();r.equipped=!!s.bag.rod;r.cast(s,{x:1,y:0});expect(r.line?.target).toBe(0);while(r.line!.elapsed<r.line!.biteAt+.01)r.tick(.01);s=r.reel(s).state;expect(s.bag.fish).toBe(1);
 expect(decodeSave(encodeSave(s))).toEqual({ok:true,state:s});
});

it('pays for a reachable shell gathering spot once per island day', () => {
  const state = createGame();
  const shell = resources.find((spot) => spot.id === 'shell-1')!;
  expect(follow(state, shell)).toBeLessThanOrEqual(75);
  const gathered = command(state, {type: 'gather', id: shell.id}).state;
  expect(gathered.bag.shells).toBe(state.bag.shells + 3);
  expect(gathered.gathered).toContain(shell.id);
  expect(command(gathered, {type: 'gather', id: shell.id}).state).toEqual(gathered);
  follow(gathered, home);
  const tomorrow = command(gathered, {type: 'rest'}).state;
  expect(tomorrow.day).toBe(state.day + 1);
  expect(follow(tomorrow, shell)).toBeLessThanOrEqual(75);
  expect(command(tomorrow, {type: 'gather', id: shell.id}).state.bag.shells).toBe(state.bag.shells + 6);
});

it('reports no safe first step from a legacy position inside opposing scenery', () => {
  const state = createGame();
  const {x, y} = state.player;
  state.decorations = [[-15, 0], [15, 0], [0, -15], [0, 15]].map(([dx, dy], i) => ({
    id: i + 1, kind: 'bench', x: x + dx, y: y + dy,
  }));
  state.nextId = 5;
  expect(clear(state, state.player)).toBe(false);
  expect(routeTo(state, workshop)).toBeNull();
  expect(state.player).toEqual({x, y});
});

it('does not return an unusably distant waypoint for a destination behind a continuous fence', () => {
  const state = createGame();
  state.player = {x: 260, y: 500};
  const center = {x: 625, y: 480};
  // Adjacent posts are about 51 units apart: individually placeable, but their
  // 30-unit blocking radii overlap around the whole fence.
  state.decorations = Array.from({length: 16}, (_, i) => {
    const angle = i * Math.PI / 8;
    return {id: i + 1, kind: 'sign', x: center.x + 130 * Math.cos(angle), y: center.y + 130 * Math.sin(angle)};
  });
  state.nextId = 17;
  expect(clear(state, state.player)).toBe(true);
  expect(routeTo(state, center)).toBeNull();
  expect(state.player).toEqual({x:260, y:500});
});
