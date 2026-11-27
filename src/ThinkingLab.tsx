import { useState } from 'react'
import { Droplets, FlaskConical, Lightbulb, MoveRight, Play, Sun } from 'lucide-react'

type Growth = 'seed' | 'green' | 'pale' | 'dry'
type Prediction = 'same' | 'different'

const results = {
  green: 'Both pots grew green leaves.',
  pale: 'Pot B made a pale sprout. With no light, it couldn’t keep growing into a green plant.',
  dry: 'Pot A sprouted. The dry seed in Pot B stayed a seed.',
}

function SeedPot({ name, growth, watered }: { name: string; growth: Growth; watered: boolean }) {
  return <div className="seed-pot" data-growth={growth} data-watered={watered} aria-hidden="true">
    <div className="pot-shoot">
      <span className="shoot-stem" />
      <span className="shoot-leaf leaf-left" />
      <span className="shoot-leaf leaf-right" />
    </div>
    <div className="pot-soil">
      <span className="root root-middle" />
      <span className="root root-left" />
      <span className="root root-right" />
      <span className="pot-seed" />
    </div>
    <span className="pot-name">{name}</span>
  </div>
}

export function GardenLab({ onReturn }: { onReturn: () => void }) {
  const [light, setLight] = useState(true)
  const [water, setWater] = useState(false)
  const [prediction, setPrediction] = useState<Prediction>()
  const [trial, setTrial] = useState(0)
  const [result, setResult] = useState<keyof typeof results>()

  function changeCondition(change: () => void) {
    change()
    setPrediction(undefined)
    setResult(undefined)
  }

  function runExperiment() {
    setTrial(value => value + 1)
    setResult(water ? light ? 'green' : 'pale' : 'dry')
  }

  return <aside className="thinking-lab" aria-labelledby="thinking-lab-title">
    <div className="lab-title">
      <span className="lab-emblem"><FlaskConical size={21} aria-hidden="true" /></span>
      <div><h2 id="thinking-lab-title" tabIndex={-1}>Garden lab</h2><p>Predict, test, and look again.</p></div>
    </div>
    <div className="pot-scene" data-shade={!light} role="img" aria-label={result ? results[result] : 'Two pots with the same kind of seed, waiting to grow.'}>
      <span className="scene-sun" aria-hidden="true" />
      <span className="scene-cloud" aria-hidden="true" />
      <div className="pot-pair" key={trial}>
        <SeedPot name="Pot A" growth={result ? 'green' : 'seed'} watered />
        <SeedPot name="Pot B" growth={result ?? 'seed'} watered={water} />
      </div>
    </div>
    <p className="lab-instruction">Pot A gets light and water. Change one thing for Pot B and see what happens.</p>
    <div className="condition-row" role="group" aria-label="Change conditions for Pot B">
      <button className="condition-toggle" aria-pressed={light} aria-label="Light" onClick={() => changeCondition(() => setLight(value => !value))}>
        <Sun size={17} aria-hidden="true" /><span>Light</span><span className="condition-status">{light ? 'On' : 'Off'}</span>
      </button>
      <button className="condition-toggle" aria-pressed={water} aria-label="Water" onClick={() => changeCondition(() => setWater(value => !value))}>
        <Droplets size={17} aria-hidden="true" /><span>Water</span><span className="condition-status">{water ? 'On' : 'Off'}</span>
      </button>
    </div>
    <fieldset className="prediction">
      <legend>What do you predict?</legend>
      <div className="prediction-options">
        <button className="idea-choice" disabled={!!result} aria-pressed={prediction === 'same'} onClick={() => setPrediction('same')}>Similar growth</button>
        <button className="idea-choice" disabled={!!result} aria-pressed={prediction === 'different'} onClick={() => setPrediction('different')}>Different growth</button>
      </div>
    </fieldset>
    <button className="lab-run" onClick={runExperiment}><Play size={16} aria-hidden="true" />{result ? 'Replay experiment' : 'Run experiment'}</button>
    <div className="lab-result" data-active={Boolean(result)}>
      <div role="status">
        {result && <>
          <strong>{results[result]}</strong>
          <p>{prediction ? 'Compare what happened with your prediction.' : 'Look for a difference between the two pots.'} What would you test next?</p>
        </>}
      </div>
      {result && <>
        <small>This is a simplified model of plant growth.</small>
        <button className="link-button" onClick={onReturn}>Write what you noticed <MoveRight size={16} aria-hidden="true" /></button>
      </>}
    </div>
  </aside>
}

const thinkingMoves = [
  { name: 'Notice', prompt: 'Find one detail in the question, picture, or passage. Why did it catch your eye?' },
  { name: 'Connect', prompt: 'Does this remind you of something you’ve seen, tried, or learned before?' },
  { name: 'Explain', prompt: 'Say what you think, then add a reason. What clue helped you decide?' },
]

export function ThinkingTools() {
  const [move, setMove] = useState(0)
  return <aside className="thinking-lab thinking-tools" aria-labelledby="thinking-lab-title">
    <div className="lab-title">
      <span className="lab-emblem"><Lightbulb size={21} aria-hidden="true" /></span>
      <div><h2 id="thinking-lab-title">Think it through</h2><p>Choose a way to get started.</p></div>
    </div>
    <div className="thinking-moves" role="group" aria-label="Ways to think about the question">
      {thinkingMoves.map((item, index) => <button className="idea-choice" key={item.name} aria-pressed={index === move} onClick={() => setMove(index)}>{item.name}</button>)}
    </div>
    <p className="thinking-move" key={move} aria-live="polite"><MoveRight size={18} aria-hidden="true" />{thinkingMoves[move].prompt}</p>
  </aside>
}
