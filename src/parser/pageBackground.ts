import type { IndexedElement } from './graphics';

export function foldPageBackground(elements:IndexedElement[],width:number,height:number){
  let count=0;
  let color='#ffffff';
  for(const item of elements){
    const e=item.element;
    if(!item.backdrop||!e.color)break;
    const next=e.color.toLowerCase();
    // Normal blending with the same uniform color is unchanged at any mask coverage.
    if(item.backdrop==='masked'&&next!==color)break;
    // A nearly full-size rectangle is removable only over an identical fill.
    // A different color needs to cover the frame to avoid losing visible edges.
    const tolerance=next===color ? .35 : .02;
    if(e.x>tolerance||e.y>tolerance||e.x+e.w<width-tolerance||e.y+e.h<height-tolerance)break;
    color=next;
    count++;
  }
  return {count,color};
}
