import {IntlProvider} from 'use-intl';
export {Button} from '@vitnode/core/components/ui/button';
export {Input} from '@vitnode/core/components/ui/input';
export {Switch as Toggle} from '@vitnode/core/components/ui/switch';
export const Provider = ({children}) => <IntlProvider locale="pl" messages={{core:{global:{}}}}>{children}</IntlProvider>;
