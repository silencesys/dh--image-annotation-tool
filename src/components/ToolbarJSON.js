import ToolbarWindow from './ToolbarWindow'
import SyntaxHighlighter from 'react-syntax-highlighter'
import style from './ToolbarJSON.module.css'
import CopyButton from './CopyButton'

const JSONToolbar = ({ name, content, close, theme, onStart, onStop }) => {
  const windowContent = JSON.stringify(content, null, 2)

  return (
    <ToolbarWindow name={name} closeToolbar={close} onStart={onStart} onStop={onStop} actions={<CopyButton text={windowContent} />}>
      <SyntaxHighlighter
        language='json'
        className={style.Code}
        style={theme}
      >
        {windowContent}
      </SyntaxHighlighter>
    </ToolbarWindow>
  )
}

export default JSONToolbar
