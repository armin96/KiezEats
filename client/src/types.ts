export interface User {
  id: number;
  name: string;
  email: string;
  role: 'customer' | 'merchant';
  default_address: string;
  default_lat: number;
  default_lng: number;
  payment_method: string;
  uber_cash_eur: number;
}

export interface Restaurant {
  id: number;
  name: string;
  cuisine: string;
  category: string;
  rating: number;
  review_count: number;
  delivery_time_min: number;
  delivery_fee: number;
  min_order: number;
  image_url: string;
  address: string;
  lat: number;
  lng: number;
  is_featured: number;
  is_open: number;
}

export interface ModifierGroup {
  title: string;
  options: { name: string; price: number }[];
}

export interface MenuItem {
  id: number;
  restaurant_id: number;
  section: string;
  name: string;
  description: string;
  price: number;
  image_url: string;
  is_popular: number;
  is_available: number;
  modifiers_json: string;
}

export interface CartItem {
  key: string;
  restaurant: Restaurant;
  menuItem: MenuItem;
  quantity: number;
  selectedModifiers: { name: string; price: number }[];
}

export interface Review {
  id: number;
  restaurant_id: number;
  user_id: number;
  author_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface OrderItem {
  id: number;
  order_id: number;
  menu_item_id: number;
  name: string;
  unit_price: number;
  quantity: number;
  selected_modifiers_json: string;
  line_total: number;
}

export interface Order {
  id: number;
  user_id: number;
  restaurant_id: number;
  status: 'placed' | 'preparing' | 'picked_up' | 'arriving' | 'delivered' | 'cancelled';
  delivery_address: string;
  delivery_lat: number;
  delivery_lng: number;
  courier_name: string;
  courier_lat: number;
  courier_lng: number;
  subtotal: number;
  delivery_fee: number;
  service_fee: number;
  tip: number;
  discount: number;
  total: number;
  promo_code: string | null;
  notes: string;
  route_json?: string;
  created_at: string;
  items: OrderItem[];
  restaurant?: {
    id: number;
    name: string;
    image_url: string;
    address: string;
    lat: number;
    lng: number;
    delivery_time_min: number;
  };
}
