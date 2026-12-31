export const Input = props => <input {...props} className={"field "+(props.className||"")} />;
export const Toggle = ({checked,onCheckedChange,...props})=><input {...props} className="toggle" type="checkbox" role="switch" checked={checked} onChange={e=>onCheckedChange(e.target.checked)} />;
export const Button = ({variant="default",...props})=><button type="button" {...props} className={"btn "+variant+" "+(props.className||"")}/>;
export const Provider = ({children}) => children;
