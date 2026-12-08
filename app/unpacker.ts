// The text of the worker that unpacks KTX2 pictures in the browser, put together when the site is
// built. It is the 3D library's own worker: its constants, the Basis Universal transcoder's
// glue, and the worker's body, joined as the library joins them when it makes the worker itself.
//
// One thing is changed. The transcoder's glue (written by Emscripten) makes two kinds of small
// function by writing their text and having it run. The page's policy lets no text be run as
// script, in a worker as on the page. So those two makers are replaced here by ones that do the
// same work with ordinary functions: the form Emscripten itself gives when it is told that text
// may not be run. If the glue ever changes so that they are not found, the build stops.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** Where the 3D library keeps the transcoder: its glue, and the transcoder itself. */
export const basisFile = (name: 'basis_transcoder.js' | 'basis_transcoder.wasm'): string =>
  createRequire(import.meta.url).resolve(`three/examples/jsm/libs/basis/${name}`);

/** From where a piece of the glue begins to the brace that closes it. */
function piece(text: string, begins: string): [from: number, to: number] {
  const from = text.indexOf(begins);
  if (from < 0 || text.indexOf(begins, from + 1) >= 0) throw new Error(`The transcoder's glue has no single "${begins}": it has changed.`);
  let [at, depth] = [text.indexOf('{', from), 0];
  for (; at < text.length; at += 1) {
    if (text[at] === '{') depth += 1;
    else if (text[at] === '}' && (depth -= 1) === 0) break;
  }
  return [from, at + 1];
}

/**
 * The maker of a function that calls into the transcoder: it turns what it is given into what
 * the transcoder takes, calls, tidies up, and turns the answer back. As the glue writes it out as
 * text, here as a function.
 */
const CALLS_IN = `function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc,isAsync){
var argCount=argTypes.length;
if(argCount<2){throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!")}
var isClassMethodFunc=argTypes[1]!==null&&classType!==null;
var needsDestructorStack=usesDestructorStack(argTypes);
var returns=argTypes[0].name!=="void";
var expected=argCount-2;
var invokerFn=function(){
if(arguments.length!==expected){throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+expected)}
var destructors=needsDestructorStack?[]:null;
var wired=isClassMethodFunc?[argTypes[1]["toWireType"](destructors,this)]:[];
for(var i=0;i<expected;++i){wired.push(argTypes[i+2]["toWireType"](destructors,arguments[i]))}
var rv=cppInvokerFunc.apply(null,[cppTargetFunc].concat(wired));
if(needsDestructorStack){runDestructors(destructors)}
else{for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){if(argTypes[i].destructorFunction!==null){argTypes[i].destructorFunction(wired[isClassMethodFunc?i-1:i-2])}}}
if(returns){return argTypes[0]["fromWireType"](rv)}
};
return createNamedFunction(humanName,invokerFn)}`;

/** The maker of a function by which the transcoder calls out: it reads what it is handed, calls, and hands the answer back. */
const CALLS_OUT = `var __emval_get_method_caller=(argCount,argTypes,kind)=>{
var types=emval_lookupTypes(argCount,argTypes);
var retType=types.shift();
argCount--;
var offsets=[];var offset=0;
for(var i=0;i<argCount;++i){offsets.push(offset);offset+=types[i]["argPackAdvance"]}
var invokerFunction=function(obj,func,destructorsRef,args){
var list=kind===0?[obj]:[];
for(var i=0;i<argCount;++i){list.push(types[i].readValueFromPointer(args+offsets[i]))}
var rv=kind===1?reflectConstruct(func,list):func.call.apply(func,list);
if(!retType.isVoid){return emval_returnValue(retType,destructorsRef,rv)}
};
var functionName=\`methodCaller<(\${types.map(t=>t.name).join(", ")}) => \${retType.name}>\`;
return emval_addMethodCaller(createNamedFunction(functionName,invokerFunction))}`;

/** The transcoder's glue, with nothing in it that runs text as script. */
export function glueWithoutText(glue: string): string {
  let made = glue;
  for (const [begins, with_] of [
    ['function craftInvokerFunction(', CALLS_IN],
    ['var __emval_get_method_caller=', CALLS_OUT]
  ] as const) {
    const [from, to] = piece(made, begins);
    made = made.slice(0, from) + with_ + made.slice(to);
  }
  // Nothing is left that would: the one helper that ran text is no longer handed any.
  if (/newFunc\(Function|new Function\(|\beval\(/.test(made))
    throw new Error("The transcoder's glue still runs text as script: it has changed.");
  return made;
}

/** The whole text of the worker. `parts` are the 3D library's reader of KTX2 pictures: its constants, and its worker as a function. */
export function workerText(
  parts: Record<'EngineFormat' | 'EngineType' | 'TranscoderFormat' | 'BasisFormat', unknown> & { BasisWorker: () => void }
): string {
  const body = parts.BasisWorker.toString();
  return [
    '/* constants */',
    `let _EngineFormat = ${JSON.stringify(parts.EngineFormat)}`,
    `let _EngineType = ${JSON.stringify(parts.EngineType)}`,
    `let _TranscoderFormat = ${JSON.stringify(parts.TranscoderFormat)}`,
    `let _BasisFormat = ${JSON.stringify(parts.BasisFormat)}`,
    '/* basis_transcoder.js */',
    glueWithoutText(readFileSync(basisFile('basis_transcoder.js'), 'utf8')),
    '/* worker */',
    body.substring(body.indexOf('{') + 1, body.lastIndexOf('}'))
  ].join('\n');
}
