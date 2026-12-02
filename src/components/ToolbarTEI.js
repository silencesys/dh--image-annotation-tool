import ToolbarWindow from './ToolbarWindow'
import SyntaxHighlighter from 'react-syntax-highlighter'
import style from './ToolbarJSON.module.css'
import CopyButton from './CopyButton'

const TEIToolbar = ({ name, code, close, theme, onStart, onStop }) => {
  return (
    <ToolbarWindow name={name} closeToolbar={close} onStart={onStart} onStop={onStop} actions={<CopyButton text={code} />}>
      <SyntaxHighlighter
        language='xml'
        className={style.Code}
        style={theme}
      >
        {code}
      </SyntaxHighlighter>
      <p className='optionsPane__Description'>
        Paste into your TEI file between <code>&lt;teiHeader&gt;</code> and <code>&lt;text&gt;</code>; link transcription with <code>@facs</code>, e.g. <code>&lt;lb facs="#id"/&gt;</code>. Keep local images next to the XML file.
      </p>
    </ToolbarWindow>
  )
}

export default TEIToolbar
