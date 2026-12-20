import * as T from '../frontend/node_modules/three/build/three.module.js';
import {RoomEnvironment} from '../frontend/node_modules/three/examples/jsm/environments/RoomEnvironment.js'
import {loadModelCar} from '../frontend/app/studio/model'
import {createDiagnostics} from '../frontend/app/studio/car'
import {gsap} from 'gsap'
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(1120,1120);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.22;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(36,1,.01,100)
scene.background=new T.Color('#0b1017');scene.environment=new T.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture;
const key=new T.DirectionalLight(0xddecff,2.1);key.position.set(3,6,-4);scene.add(key);
let car;
window.load=async(file,pt)=>{
if(car){scene.remove(car.group);car.dispose()}
car=await loadModelCar('/models/'+file+'.glb',createDiagnostics(),undefined,pt)
scene.add(car.group);car.setLights(.72,.16)
}
window.draw=(t,mode)=>{
const e=mode==='explode'?gsap.parseEase('power2.inOut')(Math.min(1,t*1.42)):0
car.setExplode(e)
const az=mode==='explode'?-.86-t*1.43:-.41-t*.72
const dist=mode==='explode'?9.4+8.2*e+3.8*Math.sin(t*3.14):8.65
cam.position.set(dist*Math.cos(az),2.4+e*6.7,dist*Math.sin(az));cam.lookAt(0,.8+e*.57,0)
r.render(scene,cam);return r.domElement.toDataURL('image/jpeg',.94).split(',')[1]
}
