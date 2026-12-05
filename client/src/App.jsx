import { RouterProvider } from 'react-router-dom';

// routing
import router from 'routes';

// project imports
import Locales from '../src/ui-component/Locales';
import NavigationScroll from '../src/layout/NavigationScroll';
import Snackbar from '../src/ui-component/extended/Snackbar';
import Notistack from '../src/ui-component/third-party/Notistack';

import ThemeCustomization from '../src/themes';

// auth provider
import { JWTProvider as AuthProvider } from '../src/contexts/JWTContext';


// ==============================|| APP ||============================== //

export default function App() {
  return (
    <ThemeCustomization>
      {/* <RTLLayout> */}
      <Locales>
        <NavigationScroll>
          <AuthProvider>
            <>
              <Notistack>
                <RouterProvider router={router} />
                <Snackbar />
              </Notistack>
            </>
          </AuthProvider>
        </NavigationScroll>
      </Locales>
      {/* </RTLLayout> */}
    </ThemeCustomization>
  );
}
